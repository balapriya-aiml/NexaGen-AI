import mammoth from "mammoth";
import { extractText as extractPdfText } from "unpdf";
import type { RagDocument, RagQueryRecord, RetrievedChunk } from "../src/types.ts";
import { EMBEDDING_MODEL, TEXT_MODEL, getGeminiClient, withRetry } from "./gemini.ts";
import { createId, loadStore, saveStore, type StoredChunk } from "./store.ts";

export const ALLOWED_EXTENSIONS = [".txt", ".md", ".pdf", ".docx"];
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

interface ExtractedSection {
  pageOrSection: string;
  text: string;
}

export function validateUploadFile(filename: string, sizeBytes: number): { valid: boolean; error?: string; ext: string } {
  const safeName = filename.replace(/[/\\]/g, "_").trim();
  const dotIdx = safeName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? safeName.slice(dotIdx).toLowerCase() : "";

  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      ext,
      error: `Unsupported file type "${ext || "unknown"}". Please upload PDF, DOCX, TXT, or MD files.`,
    };
  }
  if (sizeBytes <= 0) {
    return { valid: false, ext, error: "Uploaded file is empty." };
  }
  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return { valid: false, ext, error: "File exceeds the 15 MB upload limit." };
  }
  return { valid: true, ext };
}

export async function extractDocumentSections(
  buffer: Buffer,
  filename: string
): Promise<{ sections: ExtractedSection[]; pageCount: number }> {
  const ext = filename.slice(filename.lastIndexOf(".")).toLowerCase();

  if (ext === ".txt" || ext === ".md") {
    const raw = buffer.toString("utf-8").replace(/\r\n/g, "\n").trim();
    if (!raw) throw new Error("Document contains no readable text.");
    // Split by markdown headings when present, otherwise single text section
    const headingRegex = /^(#{1,3}\s+.+)$/gm;
    const parts = raw.split(headingRegex).filter((p) => p.trim().length > 0);
    if (parts.length > 2) {
      const sections: ExtractedSection[] = [];
      let currentLabel = "Section 1";
      let sectionNum = 1;
      for (const part of parts) {
        if (/^#{1,3}\s+/.test(part.trim())) {
          currentLabel = part.trim().replace(/^#+\s+/, "").slice(0, 60);
        } else {
          sections.push({ pageOrSection: currentLabel || `Section ${sectionNum}`, text: part.trim() });
          sectionNum++;
        }
      }
      return { sections: sections.length ? sections : [{ pageOrSection: "Section 1", text: raw }], pageCount: Math.max(1, sections.length) };
    }
    return { sections: [{ pageOrSection: "Section 1", text: raw }], pageCount: 1 };
  }

  if (ext === ".docx") {
    const res = await mammoth.extractRawText({ buffer });
    const raw = (res.value || "").replace(/\r\n/g, "\n").trim();
    if (!raw) throw new Error("No extractable text found in DOCX file.");
    const paragraphs = raw.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    const sections: ExtractedSection[] = [];
    const groupSize = Math.max(4, Math.ceil(paragraphs.length / Math.max(1, Math.ceil(raw.length / 2400))));
    for (let i = 0; i < paragraphs.length; i += groupSize) {
      const secNum = Math.floor(i / groupSize) + 1;
      sections.push({
        pageOrSection: `Section ${secNum}`,
        text: paragraphs.slice(i, i + groupSize).join("\n\n"),
      });
    }
    return { sections, pageCount: sections.length };
  }

  if (ext === ".pdf") {
    const uint8 = new Uint8Array(buffer);
    const extracted = await extractPdfText(uint8, { mergePages: false });
    const pages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text ?? "")];
    const sections: ExtractedSection[] = [];
    pages.forEach((pageText, idx) => {
      const clean = String(pageText || "").trim();
      if (clean.length > 0) {
        sections.push({ pageOrSection: `Page ${idx + 1}`, text: clean });
      }
    });
    if (sections.length === 0) {
      throw new Error("No extractable text found in PDF (it may be scanned or image-only).");
    }
    return { sections, pageCount: extracted.totalPages || sections.length };
  }

  throw new Error(`Unsupported extension: ${ext}`);
}

export function chunkSections(
  sections: ExtractedSection[],
  chunkSize = 850,
  overlap = 140
): Array<{ index: number; pageOrSection: string; text: string }> {
  const chunks: Array<{ index: number; pageOrSection: string; text: string }> = [];
  let index = 0;

  for (const section of sections) {
    const text = section.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (text.length <= chunkSize) {
      chunks.push({ index: index++, pageOrSection: section.pageOrSection, text });
      continue;
    }

    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + chunkSize, text.length);
      if (end < text.length) {
        // Prefer breaking at sentence or word boundary
        const periodIdx = text.lastIndexOf(". ", end);
        if (periodIdx > start + chunkSize * 0.55) {
          end = periodIdx + 1;
        } else {
          const spaceIdx = text.lastIndexOf(" ", end);
          if (spaceIdx > start + chunkSize * 0.6) end = spaceIdx;
        }
      }
      const slice = text.slice(start, end).trim();
      if (slice.length > 20) {
        chunks.push({ index: index++, pageOrSection: section.pageOrSection, text: slice });
      }
      if (end >= text.length) break;
      start = Math.max(start + 1, end - overlap);
    }
  }
  return chunks;
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGeminiClient();
  const vectors: number[][] = [];
  const batchSize = 16;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await withRetry(() =>
      ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: batch,
      })
    );
    const embs = response.embeddings ?? [];
    if (embs.length !== batch.length) {
      throw new Error(`Embedding API returned ${embs.length} vectors for ${batch.length} chunks.`);
    }
    for (const emb of embs) {
      if (!emb?.values || !Array.isArray(emb.values) || emb.values.length === 0) {
        throw new Error("Received empty embedding vector from Gemini API.");
      }
      vectors.push(emb.values);
    }
  }
  return vectors;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function ingestDocument(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  isDemo = false
): Promise<RagDocument> {
  const safeName = originalName.replace(/[/\\]/g, "_").trim() || "document.txt";
  const validation = validateUploadFile(safeName, buffer.length);
  if (!validation.valid) {
    throw new Error(validation.error || "Invalid document file.");
  }

  const docId = createId("doc");
  const store = loadStore();

  const { sections, pageCount } = await extractDocumentSections(buffer, safeName);
  const rawChunks = chunkSections(sections);
  const totalChars = sections.reduce((sum, s) => sum + s.text.length, 0);

  if (rawChunks.length === 0) {
    throw new Error("No chunks could be produced from the document text.");
  }

  const docRecord: RagDocument = {
    id: docId,
    name: safeName,
    mimeType,
    sizeBytes: buffer.length,
    pageCount,
    chunkCount: rawChunks.length,
    charCount: totalChars,
    status: "processing",
    uploadedAt: new Date().toISOString(),
    embeddingModel: EMBEDDING_MODEL,
    isDemo,
  };

  store.documents.unshift(docRecord);
  saveStore(store);

  try {
    const vectors = await generateEmbeddings(rawChunks.map((c) => c.text));
    const storedChunks: StoredChunk[] = rawChunks.map((chunk, i) => ({
      id: createId("chk"),
      documentId: docId,
      documentName: safeName,
      index: chunk.index,
      pageOrSection: chunk.pageOrSection,
      text: chunk.text,
      embedding: vectors[i],
    }));

    store.chunks.push(...storedChunks);
    docRecord.status = "indexed";
    saveStore(store);
    return docRecord;
  } catch (err) {
    docRecord.status = "failed";
    docRecord.error = err instanceof Error ? err.message : "Failed to generate embeddings.";
    saveStore(store);
    throw err;
  }
}

export async function retrieveRelevantChunks(
  query: string,
  topK = 5,
  documentFilterIds?: string[]
): Promise<RetrievedChunk[]> {
  const store = loadStore();
  const candidates =
    documentFilterIds && documentFilterIds.length > 0
      ? store.chunks.filter((c) => documentFilterIds.includes(c.documentId))
      : store.chunks;

  if (candidates.length === 0) return [];

  const [queryVector] = await generateEmbeddings([query]);
  if (!queryVector) return [];

  const scored = candidates
    .map((chunk) => ({
      id: chunk.id,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      index: chunk.index,
      pageOrSection: chunk.pageOrSection,
      text: chunk.text,
      score: Math.round(cosineSimilarity(queryVector, chunk.embedding) * 10000) / 10000,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

export async function queryDocumentsRag(
  question: string,
  topK = 5,
  documentFilterIds?: string[]
): Promise<RagQueryRecord> {
  const store = loadStore();
  const availableDocs =
    documentFilterIds && documentFilterIds.length > 0
      ? store.documents.filter((d) => documentFilterIds.includes(d.id) && d.status === "indexed")
      : store.documents.filter((d) => d.status === "indexed");

  if (availableDocs.length === 0) {
    throw new Error("No indexed documents are available yet. Upload a PDF, DOCX, TXT, or MD file (or load the sample paper) first.");
  }

  const retrieved = await retrieveRelevantChunks(question, topK, documentFilterIds);
  const topScore = retrieved[0]?.score ?? 0;

  // Context assembly with explicit source tags
  const contextText = retrieved
    .map(
      (chunk, i) =>
        `[SOURCE ${i + 1}] Document: ${chunk.documentName} | Location: ${chunk.pageOrSection} | Cosine Similarity: ${chunk.score.toFixed(4)}\n${chunk.text}`
    )
    .join("\n\n---\n\n");

  const ai = getGeminiClient();
  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: TEXT_MODEL,
      system_instruction: `You are NexaGen AI's grounded Retrieval-Augmented Generation (RAG) engine.
Answer the user's question using ONLY the retrieved source passages provided below.
Rules:
1. Cite every factual claim inline using the exact format [Document Name, Location].
2. If the provided passages do NOT contain enough information to answer the question, state clearly: "This information is not available in the uploaded documents." and briefly describe what related topics were found instead.
3. Never invent facts, numbers, citations, or document names outside the provided context.
4. Use clean Markdown formatting.`,
      input: `Retrieved Context:\n\n${contextText}\n\n---\n\nUser Question: ${question}`,
      store: false,
    })
  );

  const answer = interaction.output_text?.trim() || "Unable to generate a grounded response.";
  const notFound = /not available in the uploaded documents/i.test(answer);
  const record: RagQueryRecord = {
    id: createId("rag"),
    question,
    answer,
    retrievedChunks: retrieved,
    grounded: !notFound && topScore > 0.2,
    timestamp: new Date().toISOString(),
    documentFilterIds,
  };

  store.ragQueries.unshift(record);
  if (store.ragQueries.length > 50) store.ragQueries = store.ragQueries.slice(0, 50);
  saveStore(store);
  return record;
}

export const SAMPLE_RAG_DOCUMENT = {
  name: "NexaGen_RAG_Architecture_Brief.md",
  content: `# Executive Overview
NexaGen AI implements a production-oriented Retrieval-Augmented Generation (RAG) architecture designed to ground large language model responses in verifiable, user-supplied documents. Instead of relying purely on parametric model weights, incoming documents are extracted, segmented into overlapping chunks, transformed into dense vector embeddings via gemini-embedding-2, and stored in a persistent searchable vector index.

# Document Ingestion and Chunking Policy
The ingestion pipeline validates uploaded PDF, DOCX, TXT, and Markdown files up to 15 MB. Text extraction preserves page boundaries for PDFs (e.g., Page 1, Page 2) and heading or section boundaries for Markdown, TXT, and DOCX documents. Chunks target 850 characters with a 140-character sliding overlap, preferring sentence boundary breaks so semantic continuity is retained across adjacent passages.

# Semantic Vector Retrieval
When a user asks a question inside Ask Your Documents, the server converts the natural-language query into a dense embedding using gemini-embedding-2. Exact cosine similarity is computed across all indexed chunk vectors. By default, the top 5 highest-scoring passages are retrieved along with their document names, section/page labels, and numerical similarity scores.

# Grounded Generation and Hallucination Guardrails
Retrieved passages are injected into the Gemini Interactions API prompt with strict citation rules. Every factual assertion must cite [Document Name, Location]. If the retrieved context lacks the answer, the system explicitly reports: "This information is not available in the uploaded documents." rather than fabricating an answer.

# Performance Benchmarks and Recommended Settings
Internal capstone evaluation shows that a 140-character overlap preserves cross-sentence references on technical manuals while keeping index storage compact. For multi-document comparisons, raising top-k from 3 to 5 improves recall of secondary citations by roughly 18 percent without exceeding context budgets.`,
};
