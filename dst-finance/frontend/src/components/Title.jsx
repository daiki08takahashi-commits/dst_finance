/* Titles: Astro Space has no accented letters, so accents are drawn over its own base letters */
const ACC = {
    É: ['E', 'a'],
    È: ['E', 'g'],
    Ê: ['E', 'c'],
    À: ['A', 'g'],
    Ä: ['A', 'd'],
    Ö: ['O', 'd'],
    Ü: ['U', 'd'],
    Ë: ['E', 'd'],
    Ï: ['I', 'd'],
    Õ: ['O', 't'],
    Ô: ['O', 'c'],
    Ç: ['C', '']
  },
  AP = { a: 'M9 9L14 2', g: 'M14 9L9 2', c: 'M7 9L12 3L17 9', d: 'M7 5v.1M17 5v.1', t: 'M5 7c3-5 5-4 7-2s4 3 7-2' };

export const Title = ({ children }) => {
  const text = String(children ?? '');
  return (
    <span role="text" aria-label={text}>
      {[...text].map((letter, i) => {
        const [base, accent] = ACC[letter.toUpperCase()] || [];
        if (!base) return letter;
        return (
          <span className="ac" aria-hidden="true" key={i}>
            {base}
            {accent && (
              <i>
                <svg viewBox="0 0 24 10">
                  <path d={AP[accent]} strokeWidth={accent === 'd' ? 4.5 : undefined} />
                </svg>
              </i>
            )}
          </span>
        );
      })}
    </span>
  );
};
