import React from 'react';
import { Compass } from 'lucide-react';

interface CoachBarProps {
  tip: string;
  checkHow: string;
  darkSurface?: boolean;
}

export const CoachBar: React.FC<CoachBarProps> = ({
  tip,
  checkHow,
  darkSurface = false,
}) => {
  return (
    <aside
      aria-label="Coaching tip"
      className={`rounded-xl border px-4 py-3.5 text-sm ${
        darkSurface
          ? 'border-sky-500/30 bg-sky-950/30 text-sky-100'
          : 'border-blue-200 bg-blue-50/70 text-slate-900'
      }`}
    >
      <div className="flex items-start gap-3">
        <Compass
          className={`mt-0.5 h-4 w-4 shrink-0 ${
            darkSurface ? 'text-sky-300' : 'text-blue-700'
          }`}
          aria-hidden="true"
        />
        <div className="space-y-1 text-xs leading-relaxed">
          <p>
            <strong className="font-semibold">Next step to try:</strong> {tip}
          </p>
          <p className={darkSurface ? 'text-sky-200/80' : 'text-slate-600'}>
            <strong className="font-semibold">How to check if it helped:</strong>{' '}
            {checkHow}
          </p>
        </div>
      </div>
    </aside>
  );
};
