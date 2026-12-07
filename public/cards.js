// The pictures to post in a chat or at an event, in the language of the page.
// Used by the organiser page and by /pictures.
(function () {
  const CARDS = {
    de: { dir: '/og', texts: ['Zettel ziehen war gestern.', 'So geht Wichteln.', 'Ohne Zettel, ohne Hut.', 'Kein Papier. Kein Schummeln. Kein Verplappern.', 'Wichteln ohne Zettelchaos.'] },
    en: { dir: '/og/en', texts: ['Drawing slips is so last year.', 'Secret Santa, made simple.', 'No slips. No hat.', 'No paper. No peeking. No spoilers.', 'Secret Santa without the paper chaos.'] },
  };
  window.cardGrid = () => {
    const { dir, texts } = CARDS[getLang()] || CARDS.en;
    return `
      <div class="card-grid">
        ${texts.map((text, i) => `
          <a href="${dir}/${i + 1}.jpg" download="secret-clause-${i + 1}.jpg">
            <img src="${dir}/${i + 1}.jpg" alt="${esc(text)}" width="1200" height="630" loading="lazy">
            <span>${t('admin_cards_download')}</span>
          </a>`).join('')}
      </div>`;
  };
})();
