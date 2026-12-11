import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  rankCandidatesBySimilarity,
  type SmartMatchCandidate,
} from './src/utils/embeddings.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '12mb' }));

// Bounded server-side embedding cache keyed by SHA-256 of candidate content
const MAX_EMBEDDING_CACHE = 500;
const embeddingCache = new Map<string, number[]>();

function setCachedEmbedding(key: string, vector: number[]) {
  if (embeddingCache.size >= MAX_EMBEDDING_CACHE) {
    const oldestKey = embeddingCache.keys().next().value;
    if (oldestKey) embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(key, vector);
}

function readSafeSpecimenImage(assetPath?: string): { data: string; mimeType: string } | null {
  if (!assetPath || typeof assetPath !== 'string') return null;
  const baseName = path.basename(assetPath);
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(baseName)) return null;

  const assetsDirs = [
    path.resolve(__dirname, 'src/assets/images'),
    path.resolve(__dirname, 'dist/src/assets/images'),
  ];

  for (const dir of assetsDirs) {
    const resolved = path.resolve(dir, baseName);
    if (!resolved.startsWith(dir + path.sep)) continue;
    if (fs.existsSync(resolved)) {
      const ext = path.extname(baseName).toLowerCase();
      const mimeType =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return {
        data: fs.readFileSync(resolved).toString('base64'),
        mimeType,
      };
    }
  }
  return null;
}

const ALLOWED_SERIES = [
  'morgan_dollar',
  'peace_dollar',
  'walking_liberty_half',
  'franklin_half',
  'standing_liberty_quarter',
  'washington_quarter',
  'mercury_dime',
  'roosevelt_dime',
  'buffalo_nickel',
  'jefferson_nickel',
  'lincoln_wheat_cent',
];

const ALLOWED_MINTS = ['P', 'D', 'S', 'O', 'CC', 'W', 'UNKNOWN'];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/analyze-coin', async (req, res) => {
  try {
    const { imageBase64, mimeType, hintSeries } = req.body ?? {};
    if (typeof imageBase64 !== 'string' || imageBase64.length < 32) {
      return res.status(400).json({ error: 'Please provide a valid coin image capture.' });
    }

    const safeMime =
      typeof mimeType === 'string' && /^image\/(jpeg|jpg|png|webp)$/.test(mimeType)
        ? mimeType
        : 'image/jpeg';

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Optical AI service key is not configured yet. Set GEMINI_API_KEY in Settings > Secrets, or use the quick-attribution controls below.',
      });
    }

    const strippedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
    const seriesHintText =
      typeof hintSeries === 'string' && ALLOWED_SERIES.includes(hintSeries)
        ? `The user is currently sorting a batch expected to contain: ${hintSeries}. Confirm or correct if the photo shows a different US coin series.`
        : '';

    const systemInstruction = `You are a veteran American numismatist helping a family archivist with zero coin training sort an inherited estate of uncirculated 20th-century US coins via smartphone camera.
Be strictly honest and conservative:
- Never fabricate a mint mark if the side showing the mint mark is not visible in the photo. Instead set mintMark to "UNKNOWN", mintMarkVisible to false, and instruct the user in opticalGuidance on exactly where to flip and look (using clock positions like "6 o'clock below the wreath bow").
- Flag potential cleaning (unnatural mirror glare or parallel hairlines) by setting luster to "cleaned".
- Identify the exact 20th-century US series from the allowed enum, read the 4-digit year if visible, and note surface contact marks and strike sharpness.
- Check if the date/mint/design matches any major sleeper variety (codes: 1916-D_MERC, 1942-1_MERC, 1921-D_MERC, 1932-D_WASH, 1932-S_WASH, 1921-D_WALKER, 1938-D_WALKER, 1921_PEACE_HR, 1928-P_PEACE, 1934-S_PEACE, 1903-S_MORGAN, 1901-P_MORGAN, 1916_SLQ, 1909-S_VDB_CENT, 1955_DDO_CENT, 1937-D_3LEG_BUFF, 1950-D_JEFF) or leave suggestedVarietyCode empty string "".
Keep opticalGuidance to 1–2 concise, practical sentences and visualObservations to 2–3 short plain-English observations.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: strippedBase64,
            },
          },
          {
            text: `Analyze this 20th-century US coin photograph for an estate cataloging workflow. ${seriesHintText}`,
          },
        ],
      },
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            series: {
              type: Type.STRING,
              description: `One of: ${ALLOWED_SERIES.join(', ')}`,
            },
            year: {
              type: Type.INTEGER,
              nullable: true,
              description: 'Four-digit coin date if legible, otherwise null',
            },
            mintMark: {
              type: Type.STRING,
              description: `One of: ${ALLOWED_MINTS.join(', ')}`,
            },
            sideVisible: {
              type: Type.STRING,
              description: 'One of: obverse, reverse, unclear',
            },
            mintMarkVisible: {
              type: Type.BOOLEAN,
              description: 'True only if the mint mark zone is clearly visible in this photo',
            },
            suggestedVarietyCode: {
              type: Type.STRING,
              description: 'Matching sleeper code if applicable, else empty string',
            },
            luster: {
              type: Type.STRING,
              description: 'One of: cleaned, satin, blazing',
            },
            contactMarks: {
              type: Type.STRING,
              description: 'One of: heavy, light, clean',
            },
            strike: {
              type: Type.STRING,
              description: 'One of: soft, average, sharp',
            },
            confidence: {
              type: Type.STRING,
              description: 'One of: high, medium, low',
            },
            opticalGuidance: {
              type: Type.STRING,
              description: 'Plain-English guidance on what to inspect or flip next',
            },
            visualObservations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 to 3 concrete visual observations about luster, marks, and strike',
            },
          },
          required: [
            'series',
            'mintMark',
            'sideVisible',
            'mintMarkVisible',
            'suggestedVarietyCode',
            'luster',
            'contactMarks',
            'strike',
            'confidence',
            'opticalGuidance',
            'visualObservations',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return res.status(502).json({ error: 'Optical analyzer returned an empty response.' });
    }

    const parsed = JSON.parse(rawText);
    const normalizedSeries = ALLOWED_SERIES.includes(parsed.series)
      ? parsed.series
      : ALLOWED_SERIES.includes(hintSeries)
        ? hintSeries
        : 'morgan_dollar';

    const normalizedMint = ALLOWED_MINTS.includes(parsed.mintMark) ? parsed.mintMark : 'UNKNOWN';

    return res.json({
      series: normalizedSeries,
      year:
        typeof parsed.year === 'number' && parsed.year >= 1878 && parsed.year <= 2005
          ? Math.round(parsed.year)
          : null,
      mintMark: normalizedMint,
      sideVisible: ['obverse', 'reverse', 'unclear'].includes(parsed.sideVisible)
        ? parsed.sideVisible
        : 'unclear',
      mintMarkVisible: Boolean(parsed.mintMarkVisible),
      suggestedVarietyCode:
        typeof parsed.suggestedVarietyCode === 'string' ? parsed.suggestedVarietyCode : '',
      luster: ['cleaned', 'satin', 'blazing'].includes(parsed.luster) ? parsed.luster : 'satin',
      contactMarks: ['heavy', 'light', 'clean'].includes(parsed.contactMarks)
        ? parsed.contactMarks
        : 'light',
      strike: ['soft', 'average', 'sharp'].includes(parsed.strike) ? parsed.strike : 'average',
      confidence: ['high', 'medium', 'low'].includes(parsed.confidence)
        ? parsed.confidence
        : 'medium',
      opticalGuidance:
        typeof parsed.opticalGuidance === 'string' && parsed.opticalGuidance.length > 0
          ? parsed.opticalGuidance
          : 'Align the coin squarely inside the millimeter reticle and check the highlighted mint mark zone.',
      visualObservations: Array.isArray(parsed.visualObservations)
        ? parsed.visualObservations.slice(0, 4).map(String)
        : [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Optical analysis failed.';
    console.error('Analyze coin error:', message);
    return res.status(500).json({ error: message });
  }
});

app.post('/api/smart-match', async (req, res) => {
  const startedAt = Date.now();
  try {
    const { queryText, imageBase64, mimeType, candidates, limit } = req.body ?? {};

    const cleanQueryText =
      typeof queryText === 'string' ? queryText.trim().slice(0, 600) : '';
    const strippedBase64 =
      typeof imageBase64 === 'string' && imageBase64.length >= 32
        ? imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
        : '';

    if (!cleanQueryText && !strippedBase64) {
      return res.status(400).json({
        error: 'Provide a plain-English description, a coin image, or both to run Smart Match.',
      });
    }

    if (!Array.isArray(candidates) || candidates.length === 0) {
      return res.status(400).json({ error: 'No catalog candidates were supplied for matching.' });
    }

    const safeMime =
      typeof mimeType === 'string' && /^image\/(jpeg|jpg|png|webp)$/.test(mimeType)
        ? mimeType
        : 'image/jpeg';

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'Smart Match requires GEMINI_API_KEY in Settings > Secrets so the server can compute Gemini Embedding 2 vectors.',
      });
    }

    const safeLimit =
      typeof limit === 'number' && Number.isFinite(limit)
        ? Math.max(1, Math.min(30, Math.round(limit)))
        : 12;

    const validCandidates: SmartMatchCandidate[] = candidates
      .slice(0, 120)
      .filter(
        (c): c is SmartMatchCandidate =>
          Boolean(c) &&
          typeof c.id === 'string' &&
          typeof c.title === 'string' &&
          typeof c.searchText === 'string' &&
          c.searchText.trim().length > 0
      )
      .map((c) => ({
        ...c,
        searchText: c.searchText.trim().slice(0, 1000),
      }));

    if (validCandidates.length === 0) {
      return res.status(400).json({ error: 'No valid candidate records found.' });
    }

    // 1. Compute query embedding using gemini-embedding-2 (text, image, or fused multimodal)
    const queryParts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [];
    if (cleanQueryText) {
      queryParts.push({ text: cleanQueryText });
    }
    if (strippedBase64) {
      queryParts.push({
        inlineData: {
          data: strippedBase64,
          mimeType: safeMime,
        },
      });
    }

    const queryEmbedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents:
        queryParts.length === 1 && 'text' in queryParts[0]
          ? queryParts[0].text
          : { parts: queryParts },
    });

    const queryVector = queryEmbedRes.embeddings?.[0]?.values;
    if (!queryVector || queryVector.length === 0) {
      return res.status(502).json({ error: 'Gemini Embedding 2 returned an empty query vector.' });
    }

    // 2. Resolve candidate embeddings cleanly by modality so text-only queries are never
    // penalized when a candidate also has a specimen photo.
    const isVisualQuery = Boolean(strippedBase64);
    const textVectors = new Map<string, number[]>();
    const multimodalVectors = new Map<string, number[]>();

    const uncachedTextCandidates: Array<{ candidate: SmartMatchCandidate; cacheKey: string }> = [];
    const uncachedMultimodalCandidates: Array<{
      candidate: SmartMatchCandidate;
      cacheKey: string;
      img: { data: string; mimeType: string };
    }> = [];

    for (const candidate of validCandidates) {
      const textCacheKey = crypto
        .createHash('sha256')
        .update(`text|${candidate.searchText}`)
        .digest('hex');

      const cachedText = embeddingCache.get(textCacheKey);
      if (cachedText && cachedText.length === queryVector.length) {
        textVectors.set(candidate.id, cachedText);
      } else {
        uncachedTextCandidates.push({ candidate, cacheKey: textCacheKey });
      }

      if (isVisualQuery) {
        const specimenImg = readSafeSpecimenImage(candidate.imageAssetPath);
        if (specimenImg) {
          const mmCacheKey = crypto
            .createHash('sha256')
            .update(`mm|${candidate.searchText}|${path.basename(candidate.imageAssetPath!)}`)
            .digest('hex');

          const cachedMm = embeddingCache.get(mmCacheKey);
          if (cachedMm && cachedMm.length === queryVector.length) {
            multimodalVectors.set(candidate.id, cachedMm);
          } else {
            uncachedMultimodalCandidates.push({
              candidate,
              cacheKey: mmCacheKey,
              img: specimenImg,
            });
          }
        }
      }
    }

    // Embed uncached text candidates individually with bounded concurrency
    const CONCURRENCY = 10;
    for (let i = 0; i < uncachedTextCandidates.length; i += CONCURRENCY) {
      const slice = uncachedTextCandidates.slice(i, i + CONCURRENCY);
      const sliceResults = await Promise.all(
        slice.map(async (item) => {
          const resItem = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: item.candidate.searchText,
          });
          return { item, vec: resItem.embeddings?.[0]?.values };
        })
      );

      for (const { item, vec } of sliceResults) {
        if (vec && vec.length > 0) {
          setCachedEmbedding(item.cacheKey, vec);
          textVectors.set(item.candidate.id, vec);
        }
      }
    }

    // Embed uncached multimodal specimen candidates (text + macro coin image) for visual queries
    for (let i = 0; i < uncachedMultimodalCandidates.length; i += CONCURRENCY) {
      const slice = uncachedMultimodalCandidates.slice(i, i + CONCURRENCY);
      const mmResults = await Promise.all(
        slice.map(async (item) => {
          const resItem = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: {
              parts: [
                { text: item.candidate.searchText },
                { inlineData: { data: item.img.data, mimeType: item.img.mimeType } },
              ],
            },
          });
          return { item, vec: resItem.embeddings?.[0]?.values };
        })
      );

      for (const { item, vec } of mmResults) {
        if (vec && vec.length > 0) {
          setCachedEmbedding(item.cacheKey, vec);
          multimodalVectors.set(item.candidate.id, vec);
        }
      }
    }

    // 3. Compute cosine similarity and rank descending (for visual queries, prefer multimodal
    // specimen vector when available and fall back to text vector for non-imaged records)
    const paired = validCandidates
      .map((candidate) => {
        const mmVec = isVisualQuery ? multimodalVectors.get(candidate.id) : undefined;
        const txtVec = textVectors.get(candidate.id);
        const vector =
          mmVec && mmVec.length === queryVector.length
            ? mmVec
            : txtVec && txtVec.length === queryVector.length
              ? txtVec
              : [];
        return { candidate, vector };
      })
      .filter((entry) => entry.vector.length === queryVector.length);

    const matches = rankCandidatesBySimilarity(queryVector, paired, safeLimit);

    const queryMode =
      cleanQueryText && strippedBase64
        ? 'multimodal'
        : strippedBase64
          ? 'image'
          : 'text';

    return res.json({
      model: 'gemini-embedding-2',
      queryMode,
      evaluatedCount: paired.length,
      latencyMs: Date.now() - startedAt,
      matches,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Smart Match embedding search failed.';
    console.error('Smart match error:', message);
    return res.status(500).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) return next();
        const patched = transformed.code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
          'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Assay Ledger server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
