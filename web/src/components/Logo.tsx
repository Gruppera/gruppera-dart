/** The Gruppera mark: a grey chevron and a lime spiral, drawn from the logo's own geometry. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 1404 1004" role="img" aria-label="Gruppera">
      <polygon fill="#818285" points="505,0 605,99 199,505 597,903 497,1004 0,505" />
      <polygon
        fill="#8ab80a"
        points="903,0 1401,497 895,1004 795,903 1201,497 903,199 597,505 696,604 903,397 1003,497 696,804 397,505"
      />
    </svg>
  );
}
