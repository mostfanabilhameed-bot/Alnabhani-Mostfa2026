import React from 'react';

interface JudicialEmblemProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'full' | 'icon' | 'monochrome' | 'gold';
  subtitle?: string;
}

export const JudicialEmblem: React.FC<JudicialEmblemProps> = ({
  className = '',
  size = 'md',
  variant = 'full',
  subtitle = 'مكتب النائب العام',
}) => {
  const sizeMap = {
    sm: 'w-8 h-8',
    md: 'w-12 h-12',
    lg: 'w-16 h-16',
    xl: 'w-24 h-24',
  };

  const isGold = variant === 'gold';
  const primaryFill = isGold ? '#C5A059' : '#58141E';
  const secondaryFill = '#C5A059';

  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      {/* SVG Emblem: Scales of Justice with Laurel Wreath and Judicial Crest */}
      <div className={`relative flex items-center justify-center shrink-0 ${sizeMap[size]}`}>
        <svg
          viewBox="0 0 120 120"
          className="w-full h-full drop-shadow-sm transition-transform duration-300 hover:scale-105"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="شعار النيابة العامة"
        >
          {/* Outer Ornamental Ring */}
          <circle cx="60" cy="60" r="56" stroke={secondaryFill} strokeWidth="2.5" strokeDasharray="3 2" opacity="0.8" />
          <circle cx="60" cy="60" r="52" stroke={primaryFill} strokeWidth="2" />
          <circle cx="60" cy="60" r="49" fill={isGold ? '#58141E' : '#FFFFFF'} />

          {/* Laurel Wreath Left */}
          <path
            d="M 28 65 C 26 50 35 34 46 26 C 42 34 38 46 40 58 C 36 60 30 64 28 65 Z"
            fill={secondaryFill}
            opacity="0.85"
          />
          <path
            d="M 25 72 C 26 84 36 96 48 102 C 43 94 38 82 37 70 C 33 70 27 71 25 72 Z"
            fill={secondaryFill}
            opacity="0.85"
          />

          {/* Laurel Wreath Right */}
          <path
            d="M 92 65 C 94 50 85 34 74 26 C 78 34 82 46 80 58 C 84 60 90 64 92 65 Z"
            fill={secondaryFill}
            opacity="0.85"
          />
          <path
            d="M 95 72 C 94 84 84 96 72 102 C 77 94 82 82 83 70 C 87 70 93 71 95 72 Z"
            fill={secondaryFill}
            opacity="0.85"
          />

          {/* Center Pillar of Justice (Mizān) */}
          {/* Top Finial */}
          <circle cx="60" cy="28" r="4" fill={secondaryFill} />
          <path d="M 58 32 L 62 32 L 61 78 L 59 78 Z" fill={primaryFill} />
          {/* Central Scales Crossbar */}
          <rect x="36" y="38" width="48" height="3" rx="1.5" fill={secondaryFill} />
          <circle cx="60" cy="39.5" r="3" fill={primaryFill} />

          {/* Left Pan */}
          <path d="M 39 41 L 34 58 L 47 58 Z" stroke={secondaryFill} strokeWidth="1.2" fill="none" />
          <path d="M 32 58 Q 40.5 66 49 58 Z" fill={primaryFill} />

          {/* Right Pan */}
          <path d="M 81 41 L 73 58 L 86 58 Z" stroke={secondaryFill} strokeWidth="1.2" fill="none" />
          <path d="M 71 58 Q 79.5 66 88 58 Z" fill={primaryFill} />

          {/* Base of the Scale / Steps */}
          <rect x="52" y="78" width="16" height="4" rx="1" fill={secondaryFill} />
          <rect x="46" y="82" width="28" height="5" rx="1.5" fill={primaryFill} />
          <rect x="42" y="87" width="36" height="4" rx="2" fill={secondaryFill} />

          {/* Quill Pen / Islamic Star Motif at bottom */}
          <polygon
            points="60,94 62,99 67,99 63,102 65,107 60,104 55,107 57,102 53,99 58,99"
            fill={secondaryFill}
          />
        </svg>

        {/* Small replacement watermark indicator tag */}
        <span className="sr-only">شعار رسمي مبدئي قابل للاستبدال</span>
      </div>

      {/* Typography Label */}
      {variant !== 'icon' && (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className={`font-bold tracking-tight leading-snug ${isGold ? 'text-white' : 'text-stone-900'}`}>
              النيابة العامة
            </span>
            <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-[#C5A059] border border-amber-200/60 font-medium">
              قضائي
            </span>
          </div>
          <span className={`text-xs font-semibold leading-tight ${isGold ? 'text-amber-200' : 'text-[#58141E]'}`}>
            {subtitle}
          </span>
          <span className={`text-[10px] leading-none mt-0.5 font-light ${isGold ? 'text-amber-100/70' : 'text-stone-400'}`}>
            نظام الوارد الأولي الإلكتروني
          </span>
        </div>
      )}
    </div>
  );
};
