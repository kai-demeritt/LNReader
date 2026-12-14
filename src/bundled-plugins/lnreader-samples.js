const books = [
  {
    "id": "lantern-at-low-tide",
    "title": "The Lantern at Low Tide",
    "author": "LNReader",
    "summary": "When the tide exposes an old footbridge, Mara finds a lantern waiting on the far side.",
    "chapters": [
      {
        "id": "the-footbridge",
        "title": "The Footbridge",
        "text": "The bridge appeared at low tide. Mara had watched the water retreat from the harbor a hundred times, but this was the first time it had uncovered a narrow row of iron posts.\n\nShe waited until the last ripple slipped between the stones. A lantern glowed on the far bank, though she could see no one there to have lit it.\n\nHalfway across, she realized that the light was moving toward her."
      },
      {
        "id": "the-keeper",
        "title": "The Keeper",
        "text": "A girl in a yellow coat stepped out of the fog, holding the lantern high enough to light the planks between them.\n\n“You’re early,” she said.\n\nMara looked down at the wet posts. “For what?”\n\nThe girl turned the lantern east, where a second bridge was just beginning to rise from the water."
      }
    ]
  }
];

function entry(book) {
  return { name: book.title, path: book.id };
}

exports.default = {
  id: 'lnreader-samples',
  name: 'LNReader Samples',
  site: 'https://github.com/kai-demeritt/LNReader-sources',
  version: '1.0.0',

  async popularNovels(page) {
    return page === 1 ? books.map(entry) : [];
  },

  async searchNovels(query, page) {
    if (page !== 1) return [];
    const search = query.trim().toLowerCase();
    return books.filter(({ title }) => title.toLowerCase().includes(search)).map(entry);
  },

  async parseNovel(path) {
    const book = books.find(({ id }) => id === path);
    if (!book) throw new Error('Sample book unavailable.');
    return { ...entry(book), author: book.author, summary: book.summary,
      chapters: book.chapters.map(({ id, title }) => ({ name: title, path: path + '/' + id })) };
  },

  async parseChapter(path) {
    const [bookId, chapterId] = path.split('/');
    const text = books.find(({ id }) => id === bookId)?.chapters.find(({ id }) => id === chapterId)?.text;
    if (!text) throw new Error('Sample chapter unavailable.');
    return text.split(/\n\s*\n/).map((paragraph) => '<p>' + paragraph
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</p>').join('');
  },

  resolveUrl(path) {
    return this.site + '/blob/main/plugins/english/lnreader-samples.js#' + encodeURIComponent(path);
  },
};
