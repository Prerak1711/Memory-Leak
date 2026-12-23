import React, { useEffect, useState } from 'react';

interface CountdownProps {
  endsAt: number | null;
  clockOffsetMs: number;
  className?: string;
}

export const Countdown: React.FC<CountdownProps> = ({ endsAt, clockOffsetMs, className }) => {
  const [remaining, setRemaining] = useState<number>(0);

  useEffect(() => {
    if (!endsAt) {
      setRemaining(0);
      return;
    }
    const update = () => {
      const serverNow = Date.now() + clockOffsetMs;
      setRemaining(Math.max(0, Math.ceil((endsAt - serverNow) / 1000)));
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [endsAt, clockOffsetMs]);

  if (!endsAt) return null;
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const urgent = remaining <= 15;

  return (
    <span
      className={`font-mono-tab ${urgent ? 'text-red-400' : 'text-cyan-300'} ${className ?? ''}`}
      aria-live="off"
    >
      {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
    </span>
  );
};
