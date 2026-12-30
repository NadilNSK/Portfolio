import { z } from 'zod';
import {
  checkAdminRateLimit,
  fetchVerifiedScreenshots,
  isAllowedOrigin,
  verifyAdminRequest,
} from './_lib/authGuard.js';
import {
  analyzeGitHubRepository,
  GitHubAnalysisError,
} from './_lib/githubAnalyzer.js';
import {
  EVIDENCE_STATUS,
  GeminiAnalysisError,
  generateProjectWithGemini,
} from './_lib/geminiAnalyzer.js';
import { PROJECT_TYPES } from '../src/lib/projectSchema.js';

export const maxDuration = 300;

const GenerateRequestSchema = z.object({
  githubUrl: z.string().trim().min(1, 'GitHub repository URL is required.').max(500),
  screenshots: z
    .array(
      z.union([
        z.string().trim().min(1),
        z.object({
          url: z.string().trim().min(1),
          name: z.string().trim().max(180).optional(),
        }),
      ]),
    )
    .max(8, 'Upload at most 8 screenshots per AI analysis.')
    .optional()
    .default([]),
  analysisDepth: z.enum(['standard', 'deep', 'auto']).optional().default('standard'),
  projectTypeHint: z
    .enum(['', PROJECT_TYPES.SOFTWARE_ENGINEERING, PROJECT_TYPES.DATA_ANALYTICS])
    .optional()
    .default(''),
});

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export async function handleGenerateProjectRequest(
  request,
  {
    env = process.env,
    fetchImpl = fetch,
    now = () => Date.now(),
    verifyAdmin = verifyAdminRequest,
    analyzeRepo = analyzeGitHubRepository,
    fetchScreenshots = fetchVerifiedScreenshots,
    runGemini = generateProjectWithGemini,
    createSupabaseClient,
    createGenAIClient,
  } = {},
) {
  const startedAt = now();

  const originHeader = request.headers.get('origin');
  if (!isAllowedOrigin(originHeader, env)) {
    return jsonResponse({ success: false, error: 'Forbidden request origin.' }, 403);
  }

  // 1. Verify authenticated administrator session via Supabase Auth + public.admin_users
  const authResult = await verifyAdmin(request, {
    env,
    ...(createSupabaseClient ? { createSupabaseClient } : {}),
  });
  if (!authResult.ok) {
    return jsonResponse({ success: false, error: authResult.error }, authResult.status);
  }

  // 2. Per-admin rate limiting
  const rateLimit = checkAdminRateLimit(authResult.user.id, { env, now });
  if (!rateLimit.allowed) {
    return jsonResponse(
      {
        success: false,
        error: `Too many AI generation requests. Please wait ${rateLimit.retryAfterSeconds} seconds and try again.`,
        code: 'RATE_LIMITED',
      },
      429,
      { 'Retry-After': String(rateLimit.retryAfterSeconds) },
    );
  }

  // 3. Parse and validate JSON payload
  let rawBody;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse({ success: false, error: 'Invalid JSON request payload.' }, 400);
  }

  const bodyCheck = GenerateRequestSchema.safeParse(rawBody);
  if (!bodyCheck.success) {
    const firstIssue = bodyCheck.error.issues[0];
    return jsonResponse(
      {
        success: false,
        error: firstIssue?.message || 'Invalid AI generation input.',
        code: 'INVALID_INPUT',
      },
      400,
    );
  }

  const { githubUrl, screenshots: rawScreenshots, analysisDepth, projectTypeHint } = bodyCheck.data;

  // 4. Fetch & validate screenshots from trusted Supabase Storage bucket AND analyze GitHub repo
  let repoAnalysis;
  let screenshots;
  try {
    [repoAnalysis, screenshots] = await Promise.all([
      analyzeRepo(githubUrl, { env, fetchImpl }),
      fetchScreenshots(rawScreenshots, { env, fetchImpl }),
    ]);
  } catch (err) {
    if (err instanceof GitHubAnalysisError) {
      return jsonResponse(
        {
          success: false,
          error: err.message,
          code: err.code,
        },
        err.statusCode,
      );
    }

    const status = Number(err?.statusCode || 400);
    return jsonResponse(
      {
        success: false,
        error: err?.message || 'Failed to validate repository or screenshots.',
        code: err?.code || 'INPUT_FETCH_ERROR',
      },
      status,
    );
  }

  // 5. Run Google Gemini multimodal structured output generation + Zod validation
  let geminiResult;
  try {
    geminiResult = await runGemini({
      repoAnalysis,
      screenshots,
      analysisDepth,
      projectTypeHint,
      env,
      ...(createGenAIClient ? { createGenAIClient } : {}),
    });
  } catch (err) {
    if (err instanceof GeminiAnalysisError) {
      return jsonResponse(
        {
          success: false,
          error: err.message,
          code: err.code,
        },
        err.statusCode,
      );
    }
    console.error('AI project generation unexpected error:', err?.message || err);
    return jsonResponse(
      {
        success: false,
        error: 'An unexpected error occurred during AI analysis. Please try again.',
        code: 'INTERNAL_ERROR',
      },
      500,
    );
  }

  const { generated, modelUsed, analysisDepth: usedDepth } = geminiResult;

  const verifiedFeaturesCount = generated.keyFeatures.filter(
    (f) => f.status === EVIDENCE_STATUS.VERIFIED,
  ).length;
  const inferredFeaturesCount = generated.keyFeatures.filter(
    (f) => f.status === EVIDENCE_STATUS.INFERRED,
  ).length;
  const needsReviewFeaturesCount = generated.keyFeatures.filter(
    (f) => f.status === EVIDENCE_STATUS.NEEDS_REVIEW,
  ).length;

  const detectedTechCount =
    generated.techStack.frontendTech.length
    + generated.techStack.backendTech.length
    + generated.techStack.databaseTech.length
    + generated.techStack.toolsApis.length;

  const analysisSummary = {
    repoFullName: repoAnalysis.metadata.fullName,
    branch: repoAnalysis.metadata.analyzedBranch,
    defaultBranch: repoAnalysis.metadata.defaultBranch,
    subpath: repoAnalysis.metadata.subpath,
    targetUrl: repoAnalysis.metadata.targetUrl,
    totalFilesInScope: repoAnalysis.allScopeFileCount,
    filesInspectedCount: repoAnalysis.inspectedFiles.length,
    inspectedFiles: repoAnalysis.inspectedFiles.map((f) => f.path),
    treeTruncated: repoAnalysis.treeTruncated,
    hasReadme: repoAnalysis.hasReadme,
    hasManifest: repoAnalysis.hasManifest,
    screenshotsAnalyzedCount: screenshots.length,
    detectedTechCount,
    verifiedFeaturesCount,
    inferredFeaturesCount,
    needsReviewFeaturesCount,
    modelUsed,
    analysisDepth: usedDepth,
    warnings: [
      ...repoAnalysis.warnings,
      ...(generated.fieldReview?.notes || []),
    ],
    durationMs: Math.max(0, now() - startedAt),
  };

  return jsonResponse({
    success: true,
    generated,
    analysisSummary,
  });
}

export async function POST(request) {
  return handleGenerateProjectRequest(request);
}
