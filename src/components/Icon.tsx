// Small drawn icons, so the controls look the same on every system (symbol characters do not).

const PATHS = {
  play: <path d="M8 5.5v13a.5.5 0 0 0 .77.42l10-6.5a.5.5 0 0 0 0-.84l-10-6.5A.5.5 0 0 0 8 5.5Z" />,
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />,
  prev: <path d="M6 5h2.5v14H6zM19 6v12a.5.5 0 0 1-.78.41L9.5 12.4a.5.5 0 0 1 0-.82l8.72-6A.5.5 0 0 1 19 6Z" />,
  next: <path d="M15.5 5H18v14h-2.5zM5 6v12a.5.5 0 0 0 .78.41l8.72-6.01a.5.5 0 0 0 0-.82l-8.72-6A.5.5 0 0 0 5 6Z" />,
  sound: (
    <>
      <path d="M4 9.5v5h3.2l4.3 3.9a.5.5 0 0 0 .84-.37V5.97a.5.5 0 0 0-.84-.37L7.2 9.5H4Z" />
      <path d="M15.2 8.6a4.6 4.6 0 0 1 0 6.8M17.6 6.4a7.8 7.8 0 0 1 0 11.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  settings: (
    <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  ),
  expand: <path d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
  close: <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  forward: <path d="M5 12h13M12.5 6.5 18 12l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
  // what is on screen: a verse with one word marked, a word between two smaller ones, one word alone
  viewVerse: (
    <>
      <path d="M3 4.5h7v3.5H3zM12 4.5h9v3.5h-9zM3 10.25h5v3.5H3zM18 10.25h3v3.5h-3zM7 16h14v3.5H7z" opacity="0.45" />
      <rect x="9.5" y="9.5" width="7" height="5" rx="1" />
    </>
  ),
  viewContext: (
    <>
      <path d="M1.5 9.75h4.5v4.5H1.5zM18 9.75h4.5v4.5H18z" opacity="0.45" />
      <rect x="7.5" y="7" width="9" height="10" rx="1.5" />
    </>
  ),
  viewWord: <rect x="5" y="7.5" width="14" height="9" rx="1.5" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
