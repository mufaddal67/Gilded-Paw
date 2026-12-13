// What the bots say when a hand ends. Pure data plus a small picker, so the
// screens only decide *what happened* and this file decides *what to say*.
//
// Each bot has pools keyed by moment. The picker walks a shuffled bag per pool
// so a line never repeats until the whole pool has been heard, and it keeps a
// running head-to-head streak against the player for the session.
//
// Moments (not every bot has every one; missing pools fall back to win/lose):
//   win          the bot took chips off you
//   lose         you took chips off the bot
//   bigWin       the bot won a big pot
//   bigLoss      you won a big pot off the bot
//   foldWin      the bot won because you folded
//   foldLose     the bot folded and you scooped
//   push         nobody won (split pot, blackjack push)
//   botStreak    the bot has won 3, 6, 9... in a row against you
//   playerStreak you have won 3, 6, 9... in a row against the bot
//   comeback     you won right after the bot's streak of 3+
//   playerBlackjack / playerBust / dealerBust / dealerBlackjack  (blackjack)
//
// `{amount}` in a line is filled with the chips that changed hands.

export const STREAK = 3

export const BANTER = {
  vega: {
    name: 'Baroness Vega',
    win: [
      'Thank you, darling. I shall frame these chips.',
      'Lovely doing business with you.',
      'Do not look so glum. It was always going to be me.',
      'Mm. The estate thanks you for your contribution.',
      'You played that beautifully. Just not well enough.',
      'Put it on my tab. Oh wait, it is your tab.',
      'A lady never gloats. She just counts. Slowly.',
      'I will be sure to mention you in my memoirs. A footnote.',
      'Darling, your chips look so much better over here.',
      'Fortune favours the fabulous.',
      'That was fun. For one of us.',
      'Shall we go again? I do enjoy a regular.',
    ],
    lose: [
      'Hm. I let you have that one. Probably.',
      'Enjoy it, pet. I am feeling generous today.',
      'How dreadfully common of you to win.',
      'Fine. Take them. I have more in the vault.',
      'I am not upset. My monocle simply fogged up.',
      'Well played. Do not let it go to your head.',
      'Rude. Correct, but rude.',
      'I shall pretend that did not happen.',
      'You have been practising. I can tell. I hate it.',
      'Consider that a charitable donation from the estate.',
      'One hand, darling. Do not get used to it.',
      'Curses. In a very refined tone, naturally.',
    ],
    bigWin: [
      'Now THAT is a pot worthy of a baroness.',
      '{amount} chips? You shouldn\'t have. Truly, you shouldn\'t have.',
      'I may have to buy a second monocle.',
      'Darling, that was a whole wing of my manor. Thank you.',
    ],
    bigLoss: [
      '{amount}?! Somebody fetch my fainting couch.',
      'That was the good silverware, you know.',
      'I am going to need a moment. And a cup of tea.',
      'Well. There goes the summer house.',
    ],
    foldWin: [
      'Wise. Very wise. I was holding something terrifying.',
      'Running away, pet? Probably for the best.',
      'I accept your surrender.',
      'You will never know what I had. Delicious.',
    ],
    foldLose: [
      'I was bored of those cards anyway.',
      'Take it. I am saving myself for a real pot.',
      'A strategic retreat, darling. Not a loss.',
    ],
    push: [
      'A draw? How terribly polite of us both.',
      'Split it is. Very civilised.',
    ],
    botStreak: [
      'Is it hot in here or is it just my winning streak?',
      'Shall I send a car for your remaining chips?',
      'You are my favourite opponent. For obvious reasons.',
      'Darling, this is becoming a habit. Mine.',
    ],
    playerStreak: [
      'Alright, who taught you this? I want names.',
      'Again?! Are you counting my whiskers?',
      'I am beginning to suspect you are actually good.',
      'Somebody check this one\'s sleeves.',
    ],
    comeback: [
      'Oh, so now you remember how to play.',
      'Enjoy it. The streak was mine first.',
    ],
  },

  otto: {
    name: 'Otto Otter',
    win: [
      'Ooh, shiny! These are mine now.',
      'Chip chip hooray!',
      'Sorry friend, I needed snack money.',
      'I have no idea how I did that.',
      'Otter-ly delightful.',
      'Into the cheek pouch they go.',
      'Wheee! Look at all my shells.',
      'That was a good one. For me. Sorry!',
      'I am going to stack these and look at them.',
      'High five? No? Okay, high paw.',
      'Holding hands with my winnings. Like otters do.',
      'Lucky river card! Rivers love me.',
    ],
    lose: [
      'Aw, shucks. Nice one though!',
      'Welp. Those chips were heavy anyway.',
      'You got me! Good hand, friend.',
      'There goes my clam budget.',
      'I am not crying. My eyes are just wet. I am an otter.',
      'Easy come, easy float away.',
      'Hey, you are pretty good at this.',
      'Okay okay, you win this splash.',
      'My sea urchin told me to call. Bad urchin.',
      'Bluff? I thought you had nothing! You had something!',
      'Guess I will float on my back and think about it.',
      'Nice! Can I have one chip back? Just to hold?',
    ],
    bigWin: [
      'WHOA. That is a lot of shells. {amount} shells!',
      'I am rich! I am buying the whole river!',
      'I need a bigger rock to keep these on.',
      'Best. Day. Ever.',
    ],
    bigLoss: [
      'That was my entire fish fund...',
      '{amount}?! Oof. Okay. Deep breaths. Underwater breaths.',
      'I am going to go lie down on a kelp bed.',
      'Well, I did not need lunch this week.',
    ],
    foldWin: [
      'You folded? Yay! I had nothing!',
      'Shh, do not tell anyone what I had.',
      'Free chips! The best kind.',
      'Scared ya! Hehe.',
    ],
    foldLose: [
      'Nope. Not today, cards.',
      'I know when I am beat. Usually.',
      'Folding. Snack break.',
    ],
    push: [
      'We both win! Kind of! Yay!',
      'Sharing is caring.',
    ],
    botStreak: [
      'I am on a roll! A barrel roll!',
      'Am I... good at this?',
      'Three in a row! Somebody get me a fish.',
      'The river is on my side today.',
    ],
    playerStreak: [
      'Okay you are on fire. Should I get water?',
      'How do you keep DOING that?',
      'Teach me your ways, wise one.',
      'I think my cards are broken.',
    ],
    comeback: [
      'Aw, my streak! It was so nice.',
      'Okay okay, fair. Back to even-ish.',
    ],
  },

  rusty: {
    name: 'Rusty Fox',
    win: [
      'Read you like a racing form, pal.',
      'That is how we do it on the west side.',
      'Nothing personal. Strictly business.',
      'Smooth. Like butter on a hot skillet.',
      'Thanks for the donation, friend.',
      'I drew to it. Of course I drew to it.',
      'You trade junk, I trade gold. That is the difference.',
      'Pleasure doing business. Mostly my pleasure.',
      'Ka-ching. Music to my ears.',
      'I would say better luck next time, but I like this arrangement.',
      'Always bet on the fox.',
      'Old Rusty still got it.',
    ],
    lose: [
      'Hey, hey, easy now. That was a warm-up.',
      'You got lucky. Next one is mine.',
      'Alright, alright. Respect.',
      'I let you have that. Building trust.',
      'Kid has some moves. I like it.',
      'Huh. Did not see that coming.',
      'Okay, who stacked this deck? Kidding. Mostly.',
      'You and me, we are just getting started.',
      'Fine. Buy yourself something nice.',
      'Rusty bounces back. Rusty always bounces back.',
      'That draw was cursed. Cursed I tell you.',
      'Well played, partner. Do not tell anybody I said that.',
    ],
    bigWin: [
      '{amount} chips! Now THAT is a payday.',
      'Rusty eats good tonight!',
      'That is going straight in the retirement fund.',
    ],
    bigLoss: [
      '{amount}?! You cleaned me out, you rascal.',
      'Somebody call my accountant. Actually, do not.',
      'Ouch. That one is gonna sting till Tuesday.',
    ],
    foldWin: [
      'Smart move. You did not want any of this.',
      'Folding to the fox. Classic.',
      'Every time. They always blink first.',
    ],
    foldLose: [
      'Nah, I am not paying to see that.',
      'Take it. I will catch you on the next deal.',
      'I know a trap when I smell one.',
    ],
    push: [
      'Split pot? Fine. Nobody goes home sad.',
      'Same hand? Great minds, kid.',
    ],
    botStreak: [
      'Rusty is ON tonight!',
      'Keep them coming, I am collecting.',
      'Should I start charging you rent?',
    ],
    playerStreak: [
      'Okay, what is your secret? Mirrors?',
      'Three in a row? You are making me look bad.',
      'Hold on, I need to rethink my whole life.',
    ],
    comeback: [
      'And the streak ends. Ah well. Good while it lasted.',
      'So you DO know how to play.',
    ],
  },

  vesper: {
    name: 'Vesper',
    win: [
      'The house thanks you for your patronage.',
      'Purrfectly ordinary outcome.',
      'Mine. As is tradition.',
      'Do not be sad. The house always needs new curtains.',
      'I would offer sympathy, but I am a cat.',
      'Another one for the cushion fund.',
      'Statistically speaking, this is correct.',
      'I barely had to lift a paw.',
      'Chips go to the cat. That is the rule.',
      'Better luck next shuffle.',
      'Meow. That means thank you.',
    ],
    lose: [
      'Hm. Take it before I change my mind.',
      'Fine. Have your little victory.',
      'The house is mildly inconvenienced.',
      'I am not annoyed. My tail is twitching for unrelated reasons.',
      'Well played. I will be knocking something off a table later.',
      'Pay the human. Begrudgingly.',
      'Congratulations. I will be sulking in a sunbeam.',
      'You win this round. I win the nap afterwards.',
      'I knew that was coming. I just did not like it.',
      'Ugh. Fine. Payout.',
    ],
    playerBlackjack: [
      'Blackjack? Show-off.',
      'Three to two. It pains me. Physically.',
      'Oh, look at you with your ace and your ten.',
      'A natural. How very... natural.',
    ],
    playerBust: [
      'Over 21. The cards were trying to warn you.',
      'Bust. Curiosity, you know.',
      'One card too many, friend.',
      'I did not even have to play. Delightful.',
    ],
    dealerBust: [
      'I busted. Do not make it a whole thing.',
      'That card was clearly faulty.',
      'Twenty-two. I meant to do that.',
      'Even a cat lands on the wrong feet sometimes.',
    ],
    dealerBlackjack: [
      'Blackjack. Did you want insurance? Too late.',
      'Ace and a face. Sorry, not sorry.',
      'The hole card says hello.',
    ],
    bigWin: [
      '{amount} chips. The house will remember this fondly.',
      'That buys a lot of salmon.',
      'A big bet, a bigger lesson.',
    ],
    bigLoss: [
      '{amount}?! The pit boss is going to hear about this.',
      'That was the good catnip money.',
      'I need to go stare at a wall for a while.',
    ],
    push: [
      'A push. Nobody wins, nobody naps.',
      'Even. How dreadfully balanced.',
      'Tie. Your chips go back. Do not get excited.',
    ],
    botStreak: [
      'The house is having a lovely evening.',
      'Shall I just keep your chips warm for you?',
      'Again? I am starting to feel bad. Not very bad.',
    ],
    playerStreak: [
      'Are you counting cards? I am watching you.',
      'Three in a row. I am adding you to my list.',
      'Somebody shuffle that shoe. Now.',
    ],
    comeback: [
      'Oh, so the streak is over. Fine.',
      'Enjoy it. The cat always comes back.',
    ],
  },
}

function shuffled(list, rng) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function fill(line, vars) {
  return line.replace(/\{(\w+)\}/g, (match, key) => {
    const value = vars[key]
    if (value === undefined || value === null) return match
    return typeof value === 'number' ? value.toLocaleString('en-US') : String(value)
  })
}

/**
 * One bot's voice for a session. `react` takes what happened in a hand and
 * returns a line (or null when the bot has nothing to say about it).
 *
 * outcome: {
 *   result: 'win' | 'lose' | 'push' | null  — from the BOT's side
 *   amount: chips that changed hands (positive)
 *   big: boolean — a pot worth making a fuss over
 *   folded: 'you' | 'bot' | null — who gave up, if anyone
 *   event: optional special moment, e.g. 'playerBlackjack'
 * }
 */
export function createBanter(botId, { rng = Math.random } = {}) {
  const pools = BANTER[botId]
  if (!pools) throw new Error(`No banter for ${botId}`)
  const bags = new Map()
  const lastSaid = new Map()
  let botStreak = 0
  let playerStreak = 0

  function draw(key) {
    const pool = pools[key]
    if (!pool?.length) return null
    let bag = bags.get(key)
    if (!bag || bag.length === 0) {
      bag = shuffled(pool, rng)
      // Never open a fresh bag with the line we just said.
      if (bag.length > 1 && bag[bag.length - 1] === lastSaid.get(key)) bag.unshift(bag.pop())
      bags.set(key, bag)
    }
    const line = bag.pop()
    lastSaid.set(key, line)
    return line
  }

  function moment({ result, big, folded, event }, priorBotStreak) {
    const order = []
    if (event) order.push(event)
    if (result === 'win') {
      if (botStreak >= STREAK && botStreak % STREAK === 0) order.push('botStreak')
      if (big) order.push('bigWin')
      if (folded === 'you') order.push('foldWin')
      order.push('win')
    } else if (result === 'lose') {
      if (priorBotStreak >= STREAK) order.push('comeback')
      if (playerStreak >= STREAK && playerStreak % STREAK === 0) order.push('playerStreak')
      if (big) order.push('bigLoss')
      if (folded === 'bot') order.push('foldLose')
      order.push('lose')
    } else if (result === 'push') {
      order.push('push')
    }
    return order.find((key) => pools[key]?.length) ?? null
  }

  return {
    id: botId,
    name: pools.name,
    get streak() {
      return { bot: botStreak, player: playerStreak }
    },
    react(outcome = {}) {
      const { result = null, amount = 0 } = outcome
      const priorBotStreak = botStreak
      if (result === 'win') {
        botStreak += 1
        playerStreak = 0
      } else if (result === 'lose') {
        playerStreak += 1
        botStreak = 0
      }
      const key = moment(outcome, priorBotStreak)
      if (!key) return null
      const line = draw(key)
      return line ? fill(line, { amount: Math.abs(Math.round(amount)) }) : null
    },
  }
}

// Bots keep their memory of you while the page is open, so leaving a table
// and sitting back down does not reset a streak they are enjoying.
const voices = new Map()

export function voiceFor(botId) {
  if (!voices.has(botId)) voices.set(botId, createBanter(botId))
  return voices.get(botId)
}

/* ------------------------------------------------------------ table talk */
// Lines the Hold'em bots say to each other. Every entry is a two-line
// exchange so the reply always answers the line before it.
//
//   beats[winner]   the winner teases the other bot, who answers
//   grumble[loser]  the loser mutters at the winner after you also lost
//   smallTalk       idle chatter between hands, [opener, reply] with who opens

export const TABLE_TALK = {
  beats: {
    vega: [
      ['Otto, darling, that was adorable. Truly.', 'I am going to pretend you said that nicely.'],
      ['Thank you for the shells, Otto. They match my pearls.', 'Those were my good shells!'],
      ['Another lesson for the otter. You are welcome.', 'I learned nothing and I want a snack.'],
      ['Do try to keep up, little one.', 'I am keeping up! I am just keeping up poorer.'],
      ['Otto, you called with THAT?', 'It looked friendly!'],
      ['Mine, Otto. As is customary.', 'One day, Baroness. One day.'],
      ['Shall I teach you poker, Otto? I charge by the hand.', 'You already are charging me.'],
      ['Splash all you like, the pot is still mine.', 'Splash.'],
    ],
    otto: [
      ['Hehe. Sorry Baroness!', 'You are not sorry. You are giggling.'],
      ['Look Vega, I won a thing!', 'Yes, yes. Do not wave it around, it is vulgar.'],
      ['Your chips are very shiny up close.', 'Enjoy them. They are on loan.'],
      ['Otter one, Baroness zero!', 'We are not keeping score, Otto. I am. Privately.'],
      ['I had a feeling about that one!', 'You have a feeling about every hand.'],
      ['Can I keep the monocle too?', 'Touch the monocle and you lose a paw.'],
      ['River magic, Baroness!', 'There is no such thing as river magic.'],
      ['Wheee, that was a big one.', 'I shall be speaking to my accountant.'],
    ],
  },
  grumble: {
    vega: [
      'Otto, stop humming over my chips.',
      'Lucky. Grotesquely lucky.',
      'Enjoy it, Otto. Revenge is a dish I serve with silver.',
      'I am filing a complaint with the cat.',
    ],
    otto: [
      'Aw, Vega always gets the good cards.',
      'Baroness, can I borrow a chip? No? Okay.',
      'I am going to sulk in the water now.',
      'That was my lunch money, Vega!',
    ],
  },
  smallTalk: [
    ['otto', 'Vega, do you ever just float?', 'I do not float, Otto. I glide.'],
    ['vega', 'Otto, you have kelp in your fur again.', 'It is for later.'],
    ['otto', 'Who wants half a clam?', 'Nobody wants half a clam, Otto.'],
    ['vega', 'This felt is a dreadful shade of green.', 'I like it! It looks like a pond.'],
    ['otto', 'I brought snacks for everyone!', 'They are wet, Otto. Why are they wet?'],
    ['vega', 'One day I shall buy this entire casino.', 'Can I live in the fountain?'],
    ['otto', 'Is the cat watching us? I feel watched.', 'The cat is always watching, darling.'],
    ['vega', 'Otto, sit up straight. We have company.', 'I am an otter. This IS straight.'],
    ['otto', 'Vega, what does the monocle do?', 'It makes me better than you. Clearly it works.'],
    ['vega', 'Deal faster. I have a gala at nine.', 'Can I come? I can do a backflip.'],
    ['otto', 'Good luck everybody!', 'Luck is for otters. I have breeding.'],
    ['vega', 'Otto, are you counting cards?', 'I am counting fish. Up to four so far.'],
  ],
}

/**
 * A shuffled bag over a list: every entry comes out once before any repeats,
 * and a fresh bag never opens with the entry that just closed the last one.
 */
export function createBag(list, rng = Math.random) {
  let bag = []
  let last
  return () => {
    if (!list.length) return null
    if (!bag.length) {
      bag = shuffled(list, rng)
      if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop())
    }
    last = bag.pop()
    return last
  }
}

const talkBags = new Map()

function fromBag(key, list) {
  if (!talkBags.has(key)) talkBags.set(key, createBag(list))
  return talkBags.get(key)()
}

/** [tease, reply] for `winner` beating the other bot. */
export function beatLine(winner) {
  const list = TABLE_TALK.beats[winner]
  return list ? fromBag(`beats:${winner}`, list) : null
}

/** One line for `loser`, muttered at the bot who just beat them. */
export function grumbleLine(loser) {
  const list = TABLE_TALK.grumble[loser]
  return list ? fromBag(`grumble:${loser}`, list) : null
}

/** [openerId, line, reply] for idle chatter. */
export function smallTalk() {
  return fromBag('smallTalk', TABLE_TALK.smallTalk)
}
