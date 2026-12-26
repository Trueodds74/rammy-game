const SUITS = ['S', 'H', 'D', 'C'];
const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_LABELS = {
  1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6',
  7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K'
};

function createDeck() {
  const deck = [];
  let id = 1;
  for (let d = 0; d < 2; d++) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({ id: id++, rank, suit });
      }
    }
  }
  return shuffle(deck);
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getWildCardDefinition(indicatorCard) {
  return {
    rank: indicatorCard.rank === 13 ? 1 : indicatorCard.rank + 1,
    suit: indicatorCard.suit
  };
}

function isWild(card, wildDef) {
  return card.rank === wildDef.rank && card.suit === wildDef.suit;
}

function formatCard(card) {
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

function isValidSet(naturalCards, wildCount) {
  const totalSize = naturalCards.length + wildCount;
  if (totalSize < 3 || totalSize > 4 || naturalCards.length === 0) return false;
  const targetRank = naturalCards[0].rank;
  const seenSuits = new Set();
  for (const card of naturalCards) {
    if (card.rank !== targetRank) return false;
    if (seenSuits.has(card.suit)) return false;
    seenSuits.add(card.suit);
  }
  return true;
}

function isValidRun(naturalCards, wildCount) {
  const totalSize = naturalCards.length + wildCount;
  if (totalSize < 3 || naturalCards.length === 0) return false;
  const targetSuit = naturalCards[0].suit;
  if (!naturalCards.every(c => c.suit === targetSuit)) return false;
  const ranksLow = naturalCards.map(c => c.rank);
  if (canFormConsecutive(ranksLow, wildCount)) return true;
  const ranksHigh = naturalCards.map(c => (c.rank === 1 ? 14 : c.rank));
  if (canFormConsecutive(ranksHigh, wildCount)) return true;
  return false;
}

function canFormConsecutive(ranks, wildCount) {
  if (new Set(ranks).size !== ranks.length) return false;
  const sorted = [...ranks].sort((a, b) => a - b);
  let gapsNeeded = 0;
  for (let i = 1; i < sorted.length; i++) {
    const diff = sorted[i] - sorted[i - 1];
    if (diff > 1) gapsNeeded += diff - 1;
  }
  if (wildCount < gapsNeeded) return false;
  if (sorted.length + wildCount > 13) return false;
  return true;
}

function isValidRammyHand(hand13, indicatorCard) {
  if (!Array.isArray(hand13) || hand13.length !== 13) return false;
  const wildDef = getWildCardDefinition(indicatorCard);
  const naturals = [];
  let wildCount = 0;
  for (const card of hand13) {
    if (isWild(card, wildDef)) wildCount++;
    else naturals.push(card);
  }
  return canPartition(naturals, wildCount);
}

function canPartition(remainingNaturals, wildsLeft) {
  if (remainingNaturals.length === 0) return wildsLeft === 0;
  const [anchor, ...rest] = remainingNaturals;
  for (let w = 0; w <= wildsLeft; w++) {
    const minNaturals = Math.max(1, 3 - w);
    for (let k = minNaturals; k <= remainingNaturals.length; k++) {
      const combos = getCombinations(rest, k - 1);
      for (const combo of combos) {
        const group = [anchor, ...combo];
        if (isValidSet(group, w) || isValidRun(group, w)) {
          const comboIds = new Set(combo.map(c => c.id));
          const nextRemaining = rest.filter(c => !comboIds.has(c.id));
          if (canPartition(nextRemaining, wildsLeft - w)) return true;
        }
      }
    }
  }
  return false;
}

function getCombinations(arr, choose) {
  if (choose === 0) return [[]];
  if (arr.length < choose) return [];
  const results = [];
  const [first, ...rest] = arr;
  for (const c of getCombinations(rest, choose - 1)) results.push([first, ...c]);
  for (const c of getCombinations(rest, choose)) results.push(c);
  return results;
}

function createGame(numPlayers = 4, startingChips = 20, ante = 1) {
  const deck = createDeck();
  const players = [];
  for (let i = 0; i < numPlayers; i++) {
    players.push({
      id: i,
      name: i === 0 ? 'You' : `Bot ${i}`,
      isHuman: i === 0,
      hand: deck.splice(0, 13),
      chips: startingChips - ante,
      disqualified: false
    });
  }
  const indicatorCard = deck.pop();
  const wildDef = getWildCardDefinition(indicatorCard);
  const discardPile = [deck.pop()];
  return {
    numPlayers,
    ante,
    pot: numPlayers * ante,
    players,
    drawPile: deck,
    discardPile,
    indicatorCard,
    wildDef,
    currentTurn: 0,
    phase: 'DRAW',
    winner: null,
    roundLog: [`Round started. Indicator: ${formatCard(indicatorCard)} -> Wild: ${formatCard(wildDef)}`]
  };
}
