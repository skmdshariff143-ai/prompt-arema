import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, Loader2, Search, Sparkles } from 'lucide-react';
import {
  ApiRequestError,
  fetchSavedSearchChecks,
  requestWebSearchVerify,
  SavedSearchCheckItem,
  WebSearchVerifyResponse,
} from '../../api/client';
import { useAuth } from '../../context/AuthContext';

const SAMPLE_WEB_QUERIES = [
  'What is the latest stable release version of Three.js and what major features did it add?',
  'When is the next total solar eclipse visible in North America or Asia?',
  'What is the difference between RAG and fine-tuning for grounding LLM answers?',
];

export const WebGroundingPanel: React.FC = () => {
  const { user, signInWithGoogle, getIdToken } = useAuth();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WebSearchVerifyResponse | null>(null);
  const [history, setHistory] = useState<SavedSearchCheckItem[]>([]);

  useEffect(() => {
    if (!user) {
      setHistory([]);
      return;
    }
    let cancelled = false;
    getIdToken()
      .then((token) => (token ? fetchSavedSearchChecks(token) : null))
      .then((data) => {
        if (!cancelled && data) {
          setHistory(data.history);
        }
      })
      .catch(() => {
        // Silent fallback
      });
    return () => {
      cancelled = true;
    };
  }, [user, getIdToken]);

  const runVerification = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (trimmed.length < 3) {
      setError('Enter a factual question (at least 3 characters) to verify with live Google Search.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const token = user ? await getIdToken() : null;
      const res = await requestWebSearchVerify(trimmed, token);
      setResult(res);

      if (user && token && res.savedToAccount) {
        fetchSavedSearchChecks(token)
          .then((data) => setHistory(data.history))
          .catch(() => {});
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message);
      } else {
        setError('Could not run live web verification right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerification(query);
  };

  return (
    <section
      aria-labelledby="live-web-grounding-heading"
      data-testid="web-grounding-panel"
      className="mt-10 rounded-xl border border-indigo-200/90 bg-white p-5 sm:p-6 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bonus Lab · Live Web Grounding with Google Search</span>
          </p>
          <h2
            id="live-web-grounding-heading"
            className="mt-1 font-display text-lg font-bold text-slate-950"
          >
            Verify real-world facts with live web citations
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            After practicing with the closed D1–D4 workshop documents above, test how live Google Search grounding checks real-world questions and attaches clickable web sources you can inspect yourself.
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={() => signInWithGoogle().catch(() => {})}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
            <span>Sign in to save checks</span>
          </button>
        )}
      </div>

      {/* Quick Example Prompts */}
      <div className="mt-4 flex flex-wrap gap-2">
        {SAMPLE_WEB_QUERIES.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => setQuery(sample)}
            className="rounded-lg border border-stone-200 bg-[#FAF9F5] px-3 py-1.5 text-left text-xs text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 cursor-pointer"
          >
            {sample}
          </button>
        ))}
      </div>

      {/* Search Form */}
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <label htmlFor="web-grounding-input" className="sr-only">
          Ask a real-world question to verify with Google Search
        </label>
        <input
          id="web-grounding-input"
          data-testid="web-grounding-input"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask any current or factual question to verify with Google Search..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          data-testid="web-grounding-submit"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Searching web...</span>
            </>
          ) : (
            <>
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Verify with Google Search</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
        >
          {error}
        </div>
      )}

      {/* Grounded Result */}
      {result && (
        <div
          data-testid="web-grounding-result"
          className="mt-5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-indigo-900">
              {result.mode === 'live-search'
                ? `Grounded Answer · ${result.modelUsed} + Google Search`
                : `Model Knowledge Answer · ${result.modelUsed}`}
            </span>
            {result.savedToAccount && (
              <span className="font-medium text-emerald-700">Saved to your account</span>
            )}
          </div>

          {result.notice && (
            <p className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
              {result.notice}
            </p>
          )}

          <p className="text-sm leading-relaxed text-slate-900 whitespace-pre-line break-words">
            {result.answer}
          </p>

          {result.searchQueries.length > 0 && (
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Search queries run: </span>
              {result.searchQueries.join(' · ')}
            </div>
          )}

          <div className="border-t border-indigo-200/70 pt-3">
            <p className="text-xs font-semibold text-slate-900">
              Verified Web Sources ({result.sources.length})
            </p>
            {result.sources.length > 0 ? (
              <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {result.sources.map((src) => (
                  <li key={src.uri}>
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 hover:border-indigo-400 hover:text-indigo-900 transition-colors"
                    >
                      <span className="truncate font-medium">{src.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-indigo-600" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-slate-600">
                {result.mode === 'live-search'
                  ? 'No direct web citation links were returned for this query. Try asking a more specific factual question.'
                  : 'No live web citations were attached because Google Search grounding is unavailable on the current free-tier key.'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Saved History when Signed In */}
      {user && history.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold text-slate-800">Your recent saved web checks</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {history.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuery(item.query);
                  setResult({
                    mode: 'live-search',
                    modelUsed: 'gemini-3.1-flash-lite',
                    query: item.query,
                    answer: item.answerSummary,
                    sources: item.sources,
                    searchQueries: [],
                    savedToAccount: true,
                  });
                }}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer"
              >
                <p className="text-xs font-semibold text-slate-900 line-clamp-1">{item.query}</p>
                <p className="mt-1 text-[11px] text-slate-600 line-clamp-2">{item.answerSummary}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
