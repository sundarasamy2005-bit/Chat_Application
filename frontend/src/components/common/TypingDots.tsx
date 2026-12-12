import React from 'react';

interface TypingDotsProps {
  size?: 'sm' | 'md';
  className?: string;
}

export const TypingDots: React.FC<TypingDotsProps> = ({ size = 'md', className = '' }) => {
  const dotClass = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2.5 w-2.5';

  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-label="Typing">
      <span
        className={`typing-dot ${dotClass} rounded-full bg-emerald-600 dark:bg-emerald-400`}
        style={{ animationDelay: '0ms' }}
      />
      <span
        className={`typing-dot ${dotClass} rounded-full bg-emerald-600 dark:bg-emerald-400`}
        style={{ animationDelay: '180ms' }}
      />
      <span
        className={`typing-dot ${dotClass} rounded-full bg-emerald-600 dark:bg-emerald-400`}
        style={{ animationDelay: '360ms' }}
      />
    </span>
  );
};
