import React from 'react';

export const Logo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const imgSizes = {
    sm: 'h-7 w-7',
    md: 'h-9 w-9',
    lg: 'h-11 w-11',
  };
  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
  };

  return (
    <div className="flex items-center gap-2.5 select-none">
      <img
        src="/logo.png"
        alt="ChatSphere logo"
        className={`${imgSizes[size]} rounded-xl object-contain`}
      />
      <span className={`${textSizes[size]} font-bold tracking-tight text-charcoal dark:text-white`}>
        Chat<span className="text-emerald-600 dark:text-emerald-400">Sphere</span>
      </span>
    </div>
  );
};
