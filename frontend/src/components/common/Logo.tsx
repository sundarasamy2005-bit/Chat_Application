import React from 'react';
import { MessageSquareCode } from 'lucide-react';

export const Logo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const iconSizes = {
    sm: 'h-7 w-7 rounded-lg',
    md: 'h-9 w-9 rounded-xl',
    lg: 'h-11 w-11 rounded-2xl',
  };
  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
  };

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${iconSizes[size]} flex items-center justify-center bg-gradient-to-br from-emerald-600 to-emerald-900 text-white shadow-md shadow-emerald-600/25`}
      >
        <MessageSquareCode className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
      </div>
      <span className={`${textSizes[size]} font-bold tracking-tight text-charcoal dark:text-white`}>
        Chat<span className="text-emerald-600 dark:text-emerald-400">Sphere</span>
      </span>
    </div>
  );
};
