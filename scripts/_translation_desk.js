// Each comparison has its own permanent anchor and works without JavaScript.
const volume1 = '聊齋志異/第01卷#';
const volume2 = '聊齋志異/第02卷#';
const lines = [
  {
    id: 'dinner', slug: 'the-fox-who-stole-dinner', title: 'The Fox Who Stole Dinner',
    book: 'Yuan Mei · Zibuyu, 9', source: '子不語/卷9#○狐仙知科舉',
    scene: 'The guests are hungry. A fox has taken their supper. Cai asks for it back on one condition.',
    zh: '如有一個中者', word: '一個', question: 'How many guests have to pass?',
    choices: [
      ['If one of us passes …', 'A light, quick bargain. But try reading it with the stress on “one.” Would the fox have to keep the dinner if two men passed?'],
      ['If even one of us passes …', '“Even” makes one a minimum. There is no separate word for it here. The clue comes in the next clause, where Cai spells out the only outcome that costs them supper. Nobody passes.'],
    ],
  },
  {
    id: 'city-god', slug: 'the-scholar-who-died-to-take-the-exam', title: 'The Exam for City God',
    book: 'Pu Songling · Liaozhai, 1', source: volume1+'考城隍',
    scene: 'The gods are hiring. A candidate argues that a good deed can go unrewarded.',
    zh: '有心為善，雖善不賞', word: '有心', question: 'Why did the person do good?',
    choices: [
      ['Do good deliberately …', 'This leaves the gods with a difficult case. The candidate himself is about to make a very deliberate choice to care for his mother. Listen to how the judges praise him.'],
      ['Do good for the reward …', 'It makes the verdict easier to accept. It also makes a guess about the doer’s motive. The reward appears at the end of the sentence. The opening says only that the deed was intended.'],
    ],
  },
  {
    id: 'judge', slug: 'the-hell-judge-who-came-over-for-drinks', title: 'Judge Lu',
    book: 'Pu Songling · Liaozhai, 2', source: volume2+'陸判',
    scene: 'A scholar asks a visitor from the underworld if he knows anything about exam essays.',
    zh: '陰司誦讀，與陽世略同', word: '略同', question: 'How familiar is the world below?',
    choices: [
      ['Down there we study much the same things as you do.', '“Much the same” saves room for a difference. The judge can read an essay as well as any teacher. His way of improving the writer will come as a surprise.'],
      ['Our studies are identical to yours.', 'A crisp, funny answer. But it costs us 略, the little qualification in the judge’s reply. In English, “pretty much” lets him sound like a guest making conversation over a drink.'],
    ],
  },
  {
    id: 'laughter', slug: 'the-fox-girl-who-laughed-at-everything', title: 'Yingning',
    book: 'Pu Songling · Liaozhai, 2', source: volume2+'嬰寧',
    scene: 'Yingning has promised to give up laughing. Her mother-in-law tries to soften the lesson.',
    zh: '人罔不笑，但須有時', word: '須有時', question: 'Is there a right time to laugh?',
    choices: [
      ['Everyone laughs. Just pick your moment.', 'The second sentence gives Yingning discretion. Look at the promise she actually keeps. The older woman has left an opening which the young woman never takes.'],
      ['Everyone laughs sometimes.', 'This is easy English, but it turns advice into a description. Where did 須, the mother-in-law’s little “must,” go? Without it the scene loses its negotiation over manners.'],
    ],
  },
  {
    id: 'ghost', slug: 'nie-xiaoqian-the-ghost-bride', title: 'Nie Xiaoqian',
    book: 'Pu Songling · Liaozhai, 2', source: volume2+'聶小倩',
    scene: 'Ning’s mother once left her ghostly visitor without a bed. Now she asks her to stay.',
    zh: '竟忘其為鬼', word: '竟', question: 'What has changed in this household?',
    choices: [
      ['She forgot the girl was a ghost.', 'Notice who does the forgetting. The mother’s habits change long before anyone needs to settle what a ghost can become.'],
      ['She even forgot the girl was a ghost.', '“Even” lets the narrator share our surprise. The chores that bring the two women close are so ordinary that it takes a tiny word to remind us how strange their arrangement is.'],
    ],
  },
  {
    id: 'ren', slug: 'the-fox-woman-who-kept-her-vow', title: 'The Fox Woman Who Kept Her Vow',
    book: 'Shen Jiji · Ren shi zhuan', source: '任氏傳',
    scene: 'At the close of Lady Ren’s story, the narrator finds fault with the man who loved her.',
    zh: '徒悅其色而不征其情性', word: '征', question: 'What did Zheng fail to do?',
    choices: [
      ['He loved her beauty and never understood her.', 'This gives us the result. It could describe a man who spent years trying to understand the person he loved. Would the storyteller be so hard on that man?'],
      ['He delighted in her beauty and never inquired into her nature.', '“Inquired” gives Zheng a task he might have undertaken. The narrator goes on to imagine the account a more curious observer could have left us. A love story ends as a complaint about missing evidence.'],
    ],
  },
  {
    id: 'cup', slug: 'the-fox-bride-and-the-stolen-cup', title: 'The Fox Bride and the Stolen Cup',
    book: 'Pu Songling · Liaozhai, 1', source: volume1+'狐嫁女',
    scene: 'A guest brings a cup home from a fox wedding. The last line weighs the limits of a fox’s powers.',
    zh: '狐能攝致，而不敢終留也', word: '不敢', question: 'What stops the foxes?',
    choices: [
      ['They can fetch it but cannot keep it forever.', 'This sounds like a rule of magic. It makes the cup’s return inevitable. Now reread the second banquet. How much depends on the guest deciding to give something away?'],
      ['They can fetch it but dare not keep it forever.', 'There is an asymmetry in the Chinese. 能 tells us what the foxes can do. 敢 raises a question of nerve. The narrator never tells us what they might fear.'],
    ],
  },
  {
    id: 'sickle', slug: 'the-flies-that-pointed-to-the-killer', title: 'The Flies and the Sickle',
    book: 'Song Ci · Xi Yuan Ji Lu, 2', source: '洗冤集錄/卷2',
    scene: 'An examiner points to one of the sickles laid out on the ground and asks whose it is.',
    zh: '忽有一人承當', word: '承當', question: 'What has the man admitted?',
    choices: [
      ['A man stepped forward and confessed.', 'Confessed to what? The next few words put the man under questioning, still denying the killing. In English, “confessed” makes the case end too soon.'],
      ['A man promptly claimed it.', '“It” sends us back to the examiner’s question about ownership. The man has said the sickle is his. The admission of guilt comes only after the crowd has heard the examiner’s accusation.'],
    ],
  },
];

function workshop(escape) {
  const index = lines.map((line,i) => `<a href="#${line.id}"><span>${i+1}</span> ${escape(line.title)}</a>`).join('');
  const entries = lines.map(({id,slug,title,book,source,scene,zh,word,question,choices},i)=>{
    if (!zh.includes(word)) throw Error('Missing highlighted phrase in ' + id);
    return `<article id="${id}" class="line-study">
      <div class="line-label"><span>${String(i+1).padStart(2,'0')} / ${lines.length}</span> ${escape(book)}</div>
      <h2>${escape(question)}</h2>
      <p>${escape(scene)}</p>
      <p class="line-zh" lang="zh-Hant">${escape(zh).replace(word, '<mark>'+escape(word)+'</mark>')}</p>
      <div class="line-choices">${choices.map(([choice,note],j)=>`<details data-study="${id}-${j+1}"><summary><span>${j?'B':'A'}</span> ${escape(choice)}</summary><p>${escape(note)}</p></details>`).join('')}</div>
      <div class="line-links"><a href="/posts/${slug}" data-entry="translation_desk">Read ${escape(title)} →</a><a href="https://zh.wikisource.org/wiki/${source}">Chinese source ↗</a><a href="#passages">All passages ↑</a></div>
    </article>`;
  }).join('');
  return `<nav id="passages" class="line-index" aria-label="Choose a passage">${index}</nav>${entries}`;
}
module.exports = {workshop, studyFor: slug => lines.find(line=>line.slug===slug)?.id};
