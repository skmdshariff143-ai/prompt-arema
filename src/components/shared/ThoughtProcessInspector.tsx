import React, { useState } from 'react';
import { Braces, Eye, EyeOff, List } from 'lucide-react';

export interface ThoughtProcessField {
  key: string;
  label: string;
  value: string;
  note?: string;
}

interface ThoughtProcessInspectorProps {
  enabled: boolean;
  onToggle: (next: boolean) => void;
  sourceLabel: string;
  schemaName: string;
  fields: ThoughtProcessField[];
  rawSchema: Record<string, unknown>;
  assumptions?: string[];
  specifiedByPlayer?: string[];
  flaggedIssues?: string[];
  darkSurface?: boolean;
}

export const ThoughtProcessInspector: React.FC<ThoughtProcessInspectorProps> = ({
  enabled,
  onToggle,
  sourceLabel,
  schemaName,
  fields,
  rawSchema,
  assumptions = [],
  specifiedByPlayer = [],
  flaggedIssues = [],
  darkSurface = false,
}) => {
  const [viewFormat, setViewFormat] = useState<'list' | 'json'>('list');

  const containerClass = darkSurface
    ? 'border-slate-800 bg-slate-950/75 text-slate-100'
    : 'border-slate-200 bg-slate-50/80 text-slate-900';

  const mutedText = darkSurface ? 'text-slate-400' : 'text-slate-600';
  const divider = darkSurface ? 'border-slate-800' : 'border-slate-200';

  return (
    <div className={`rounded-xl border p-4 ${containerClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {enabled ? (
              <Eye
                className={`h-4 w-4 shrink-0 ${darkSurface ? 'text-amber-300' : 'text-blue-700'}`}
                aria-hidden="true"
              />
            ) : (
              <EyeOff
                className={`h-4 w-4 shrink-0 ${mutedText}`}
                aria-hidden="true"
              />
            )}
            <span className="text-xs font-bold">Thought Process</span>
            <span className={`text-xs ${mutedText}`}>·</span>
            <span className={`text-xs truncate ${mutedText}`}>
              {schemaName} ({sourceLabel})
            </span>
          </div>
          <p className={`mt-0.5 text-xs ${mutedText}`}>
            Inspect how your natural language was translated into the game’s validated schema.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => onToggle(!enabled)}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            enabled
              ? darkSurface
                ? 'border-amber-500/60 bg-amber-600 text-white hover:bg-amber-700'
                : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
              : darkSurface
                ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
          }`}
        >
          <span>{enabled ? 'Thought Process: On' : 'Thought Process: Off'}</span>
        </button>
      </div>

      {enabled && (
        <div className={`mt-4 border-t pt-4 ${divider} space-y-4`}>
          {/* Format Switcher: Bulleted List vs Simplified JSON */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`text-xs font-medium ${mutedText}`}>
              Display format
            </span>
            <div
              className={`inline-flex rounded-lg p-0.5 ${
                darkSurface ? 'bg-slate-900 border border-slate-800' : 'bg-slate-200/70'
              }`}
              role="group"
              aria-label="Thought process format"
            >
              <button
                type="button"
                onClick={() => setViewFormat('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewFormat === 'list'
                    ? darkSurface
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-slate-950 shadow-xs'
                    : mutedText
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bulleted list</span>
              </button>
              <button
                type="button"
                onClick={() => setViewFormat('json')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewFormat === 'json'
                    ? darkSurface
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-slate-950 shadow-xs'
                    : mutedText
                }`}
              >
                <Braces className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Simplified JSON</span>
              </button>
            </div>
          </div>

          {viewFormat === 'list' ? (
            <div className="space-y-3 text-xs">
              <ul className="space-y-2">
                {fields.map((field) => (
                  <li
                    key={field.key}
                    className={`flex flex-wrap items-baseline justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0 ${divider}`}
                  >
                    <div className="space-y-0.5">
                      <span className="font-semibold">{field.label}</span>
                      <span className={`ml-2 font-mono text-[11px] ${mutedText}`}>
                        ({field.key})
                      </span>
                      {field.note && (
                        <p className={`text-[11px] ${mutedText}`}>{field.note}</p>
                      )}
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        darkSurface ? 'text-amber-300' : 'text-blue-800'
                      }`}
                    >
                      {field.value}
                    </span>
                  </li>
                ))}
              </ul>

              {specifiedByPlayer.length > 0 && (
                <div className={`border-t pt-3 ${divider}`}>
                  <p className="font-semibold">Explicitly detected in your prompt</p>
                  <ul className={`mt-1 space-y-1 ${mutedText}`}>
                    {specifiedByPlayer.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {assumptions.length > 0 && (
                <div className={`border-t pt-3 ${divider}`}>
                  <p className="font-semibold">Defaults / assumptions filled in</p>
                  <ul className={`mt-1 space-y-1 ${mutedText}`}>
                    {assumptions.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {flaggedIssues.length > 0 && (
                <div className={`border-t pt-3 ${divider}`}>
                  <p
                    className={`font-semibold ${
                      darkSurface ? 'text-rose-300' : 'text-rose-700'
                    }`}
                  >
                    Rule engine flags
                  </p>
                  <ul
                    className={`mt-1 space-y-1 ${
                      darkSurface ? 'text-rose-200' : 'text-rose-800'
                    }`}
                  >
                    {flaggedIssues.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <pre
              className={`overflow-x-auto rounded-lg border p-3.5 font-mono text-xs leading-relaxed tabular-nums ${
                darkSurface
                  ? 'border-slate-800 bg-[#080E1A] text-sky-200'
                  : 'border-slate-200 bg-slate-950 text-slate-100'
              }`}
            >
              <code>{JSON.stringify(rawSchema, null, 2)}</code>
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
