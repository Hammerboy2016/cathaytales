// Curated routes use stable slugs. Changing a title does not break these links.
const featured = 'the-fox-woman-who-kept-her-vow';
const picks = [
  ['the-hell-judge-who-came-over-for-drinks', 'Judge Lu Comes to Dinner', 'A scholar brings a statue to a drinking party. The next evening the judge walks into his house.'],
  ['the-fox-girl-who-laughed-at-everything', 'The Laughter of Yingning', 'A young woman laughs at everything, until the day she makes a promise.'],
  ['the-man-who-carried-a-letter-to-the-dragon-king', 'A Letter to the Dragon King', 'A failed scholar meets a shepherdess with a letter for her family beneath the lake.'],
];

module.exports = function readingRoutes(posts, escapeHtml) {
  const newest = posts[0];
  function minutes(slug) {
    const post = posts.find(p => p.slug === slug);
    if (!post) throw Error('Missing opening selection: ' + slug);
    return post.difficulty.minutes.replace(/^~/, '');
  }
  const tiles = picks.map(([slug, title, hook], i) => {
    const p = posts.find(p => p.slug === slug);
    return `<article>
      <a href="/posts/${slug}" data-entry="selection">
        <div class="painting scene-${i}" aria-hidden="true"></div>
        <p class="eyebrow">${p.dynasty_label} <span>·</span> ${minutes(slug)} read</p>
        <h3>${title}</h3>
        <p>${hook}</p>
      </a>
    </article>`;
  }).join('');
  return `<section class="spotlight" aria-labelledby="cover-title">
      <div class="cover-copy">
        <p class="eyebrow"><span class="rule"></span> Featured tale <span>·</span> Tang dynasty</p>
        <h1 id="cover-title">The Fox Woman<br>Who Kept Her Vow</h1>
        <p class="standfirst">In the streets of Chang’an, a man falls in love with a fox spirit. She asks to stay behind when he travels west. Why won’t he listen?</p>
        <div class="cover-actions"><a class="primary-link" href="/posts/${featured}" data-entry="featured">Read the tale <span aria-hidden="true">→</span></a>
        <span class="duration">${minutes(featured)} read</span></div>
        <a href="/posts/${newest.slug}" class="latest-story" data-entry="latest"><span>Latest</span> ${escapeHtml(newest.title.split(/: | — /)[0])} →</a>
      </div>
      <div class="cover-art"><img src="/assets/og-image.png" fetchpriority="high" width="512" height="512" alt="A black fox on a misty ridge beneath a vermilion sun"></div>
    </section>
    <aside class="desk-sample" aria-labelledby="sample-title">
      <div><p class="eyebrow">A short read · ${minutes('the-fox-who-stole-dinner')}</p>
        <h2 id="sample-title">One pass buys dinner</h2>
        <p>A fox has taken the food. Can a roomful of hungry scholars win it back?</p>
        <a href="/posts/the-fox-who-stole-dinner" data-entry="short_read">Read the story →</a>
      </div>
      <div class="sample-line">
        <p lang="zh-Hant">如有<mark>一個</mark>中者</p>
        <p>“If even one of us is going to pass …”</p>
        <a href="/essays/#dinner">Why add “even”? Compare two translations →</a>
      </div>
    </aside>
    <section class="selections" aria-labelledby="selections-title">
      <div class="shelf-title"><h2 id="selections-title">Where to start</h2><a href="#stories">All ${posts.length} tales <span aria-hidden="true">→</span></a></div>
      <div class="selections-grid">${tiles}</div>
    </section>`;
};
