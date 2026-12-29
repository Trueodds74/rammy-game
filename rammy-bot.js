// Rammy bots. They play fair: a bot only uses its own cards and what lies face up on the table.
const BOT_LEVELS = {
  easy: { takes: false, outs: false, slip: 0.45 },   // slip = how often it throws a careless card
  normal: { takes: true, outs: false, slip: 0.3 },
  hard: { takes: true, outs: true, slip: 0 }
};

// Every group the bot could lay down, as { mask, wilds }. Runs of 6 or more are covered by shorter ones.
function botMelds(cards, wildCount) {
  const melds = [];
  const n = cards.length;
  const grow = (start, group, mask) => {
    if (group.length) {
      for (let w = Math.max(0, 3 - group.length); w <= wildCount; w++) {
        if (group.length + w <= 5 && (isValidSet(group, w) || isValidRun(group, w))) { melds.push({ mask, wilds: w }); break; }
      }
    }
    if (group.length === 5) return;
    for (let i = start; i < n; i++) {
      const c = cards[i];
      const set = group.every(g => g.rank === c.rank && g.suit !== c.suit);
      const run = group.every(g => g.suit === c.suit && g.rank !== c.rank &&
        (Math.abs(g.rank - c.rank) <= 4 || (g.rank === 1 && c.rank >= 10) || (c.rank === 1 && g.rank >= 10)));
      if (set || run) grow(i + 1, [...group, c], mask | (1 << i));
    }
  };
  grow(0, [], 0);
  return melds;
}

// How many unseen cards would turn these two loose cards into a group?
function botPairOuts(a, b, unseen) {
  let outs = 0;
  if (a.rank === b.rank && a.suit !== b.suit) {
    for (const s of SUITS) if (s !== a.suit && s !== b.suit) outs += unseen(a.rank, s);
  } else if (a.suit === b.suit && a.rank !== b.rank) {
    for (const [x, y] of [[a.rank, b.rank], [a.rank === 1 ? 14 : a.rank, b.rank === 1 ? 14 : b.rank]]) {
      const lo = Math.min(x, y), hi = Math.max(x, y);
      if (hi - lo > 2 || (a.rank !== 1 && b.rank !== 1 && outs)) continue;
      const need = hi - lo === 2 ? [lo + 1] : [lo - 1, hi + 1];
      for (const r of need) if (r >= 1 && r <= 14) outs += unseen(r === 14 ? 1 : r, a.suit);
    }
  }
  return outs;
}

// Best way to split a hand. score: 10 for each grouped card, plus a little for promising pairs.
function botRead(hand, wildDef, unseen) {
  const cards = hand.filter(c => !isWild(c, wildDef));
  const wildCount = hand.length - cards.length;
  const melds = botMelds(cards, wildCount);
  const n = cards.length;
  const by = cards.map((_, i) => melds.filter(m => (m.mask & (1 << i)) && !(m.mask & ((1 << i) - 1))));
  const link = cards.map((a, i) => cards.map((b, j) => (j > i ? botPairOuts(a, b, unseen) : 0)));
  let best = { score: -1, loose: n, groups: [], looseCards: [] };
  const walk = (i, used, wilds, loose, groups) => {
    while (i < n && (used & (1 << i))) i++;
    if (i === n) {
      let score = 10 * (n - loose.length) + 12 * wilds;
      const near = loose.map(() => 0);
      for (let x = 0; x < loose.length; x++) for (let y = x + 1; y < loose.length; y++) {
        const o = link[loose[x]][loose[y]];
        near[x] = Math.max(near[x], o); near[y] = Math.max(near[y], o);
        score += 0.15 * o;
      }
      for (const v of near) score += 0.6 * v;
      if (score > best.score) best = { score, loose: loose.length, groups: groups.slice(), looseCards: loose.map(k => cards[k]) };
      return;
    }
    for (const m of by[i]) {
      if ((m.mask & used) || m.wilds > wilds) continue;
      groups.push(m); walk(i + 1, used | m.mask, wilds - m.wilds, loose, groups); groups.pop();
    }
    loose.push(i); walk(i + 1, used, wilds, loose, groups); loose.pop();
  };
  walk(0, 0, wildCount, [], []);
  best.groups = best.groups.map(m => ({ cards: cards.filter((_, i) => m.mask & (1 << i)), wilds: m.wilds }));
  return best;
}

// Counts copies of a card the bot has not seen. Without card counting it assumes one is left.
function botUnseen(hand, game, counts) {
  if (!counts) return () => 1;
  const seen = {};
  for (const c of [...hand, ...game.discardPile, game.indicatorCard]) seen[c.rank + c.suit] = (seen[c.rank + c.suit] || 0) + 1;
  return (rank, suit) => Math.max(0, 2 - (seen[rank + suit] || 0));
}

// The card to throw from 14, or { close: card } when the other 13 win.
function botChoose(hand14, game, level) {
  const unseen = botUnseen(hand14, game, level.outs);
  const options = hand14.map(card => {
    if (isWild(card, game.wildDef)) return null;
    const rest = hand14.filter(c => c.id !== card.id);
    return { card, rest, read: botRead(rest, game.wildDef, unseen) };
  }).filter(Boolean).sort((a, b) => b.read.score - a.read.score);
  const win = options.find(o => o.read.loose === 0 && isValidRammyHand(o.rest, game.indicatorCard));
  if (win) return { close: win.card, read: win.read };
  let pick = options[0];
  if (Math.random() < level.slip) pick = options[Math.min(options.length - 1, 1 + Math.floor(Math.random() * 4))];
  return { drop: pick.card, read: pick.read };
}

// Should the bot take the face-up card? Only if it completes or grows a group.
function botWantsDiscard(hand, game, level) {
  const top = game.discardPile[game.discardPile.length - 1];
  if (!top || !level.takes) return false;
  if (isWild(top, game.wildDef)) return true;
  const unseen = botUnseen([...hand, top], game, level.outs);
  const now = botRead(hand, game.wildDef, unseen);
  const next = botChoose([...hand, top], game, { ...level, slip: 0 });
  return !!next.close || (next.drop.id !== top.id && next.read.loose < now.loose);
}

function botShowHand(read) {
  return read.groups.map(g => g.cards.slice().sort((a, b) => a.rank - b.rank).map(formatCard).join(' ') + ' + WILD'.repeat(g.wilds)).join('  |  ');
}
