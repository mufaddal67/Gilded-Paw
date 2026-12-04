// Blackjack: a six-deck shoe, dealer stands on all 17s, blackjack pays 3:2,
// double after split, split to four hands, split aces get one card each,
// insurance pays 2:1.
import { createDeck, shuffle } from './cards.js'

export const RULES = {
  decks: 6,
  dealerStandsSoft17: true,
  blackjackPays: 1.5,
  doubleAfterSplit: true,
  maxHands: 4,
  splitAcesOneCard: true,
  reshuffleAt: 0.25,
  insurancePays: 2,
  insuranceFraction: 0.5,
}

export function cardValue(card) {
  return card.rank === 14 ? 11 : Math.min(10, card.rank)
}

export function handValue(cards) {
  let total = 0
  let aces = 0
  for (const card of cards) {
    if (card.rank === 14) {
      aces++
      total += 11
    } else {
      total += Math.min(10, card.rank)
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10
    aces--
  }
  return { total, soft: aces > 0 }
}

export function isBlackjack(cards) {
  return cards.length === 2 && handValue(cards).total === 21
}

export function canSplitCards(cards) {
  return cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1])
}

export class Blackjack {
  constructor(rules = RULES) {
    this.rules = rules
    this.round = 0
    this.shoe = shuffle(createDeck(rules.decks))
    this.cutCard = Math.floor(this.shoe.length * rules.reshuffleAt)
    this.dealer = []
    this.hands = []
    this.active = 0
    this.insurance = 0
    this.phase = 'bet' // bet | insurance | player | dealer | done
    this.settlement = null
    this.reshuffled = false
    this.lastInsuranceResult = null
  }

  get shoeRemaining() {
    return this.shoe.length
  }

  get shoeSize() {
    return this.rules.decks * 52
  }

  get revealHole() {
    return this.phase === 'dealer' || this.phase === 'done'
  }

  get dealerUpcard() {
    return this.dealer[0] ?? null
  }

  get dealerTotal() {
    return handValue(this.dealer)
  }

  get currentHand() {
    return this.hands[this.active] ?? null
  }

  get maxInsurance() {
    const hand = this.hands[0]
    return hand ? Math.floor(hand.bet * this.rules.insuranceFraction) : 0
  }

  draw() {
    if (this.shoe.length === 0) this.newShoe()
    return this.shoe.pop()
  }

  newShoe() {
    this.shoe = shuffle(createDeck(this.rules.decks))
    this.reshuffled = true
  }

  startRound(bet) {
    if (this.shoe.length < this.cutCard) this.newShoe()
    this.round++
    this.dealer = []
    this.insurance = 0
    this.settlement = null
    this.reshuffled = false
    this.hands = [{ cards: [], bet, done: false, doubled: false, split: false, result: null, payout: 0 }]
    this.active = 0
    this.phase = 'player'

    this.hands[0].cards.push(this.draw())
    this.dealer.push(this.draw())
    this.hands[0].cards.push(this.draw())
    this.dealer.push(this.draw())

    if (this.dealerUpcard.rank === 14) {
      this.phase = 'insurance'
      return this
    }
    if (isBlackjack(this.dealer)) {
      this.settle()
      return this
    }
    if (isBlackjack(this.hands[0].cards)) {
      this.settle()
      return this
    }
    return this
  }

  takeInsurance(amount) {
    if (this.phase !== 'insurance') return false
    const stake = Math.max(0, Math.min(Math.floor(amount), this.maxInsurance))
    if (stake <= 0) return false
    this.insurance = stake
    this.afterInsurance()
    return true
  }

  declineInsurance() {
    if (this.phase !== 'insurance') return false
    this.insurance = 0
    this.afterInsurance()
    return true
  }

  afterInsurance() {
    this.lastInsuranceResult = isBlackjack(this.dealer) ? 'won' : 'lost'
    if (isBlackjack(this.dealer) || isBlackjack(this.hands[0].cards)) {
      this.settle()
      return
    }
    this.phase = 'player'
  }

  canDouble() {
    const hand = this.currentHand
    return this.phase === 'player' && !!hand && hand.cards.length === 2 && !hand.done &&
      (!hand.split || this.rules.doubleAfterSplit)
  }

  canSplit() {
    const hand = this.currentHand
    return this.phase === 'player' && !!hand && this.hands.length < this.rules.maxHands && canSplitCards(hand.cards)
  }

  canHit() {
    return this.phase === 'player' && !!this.currentHand && !this.currentHand.done
  }

  hit() {
    if (!this.canHit()) return false
    const hand = this.currentHand
    hand.cards.push(this.draw())
    if (handValue(hand.cards).total >= 21) {
      hand.done = true
      this.advance()
    }
    return true
  }

  stand() {
    if (!this.canHit()) return false
    this.currentHand.done = true
    this.advance()
    return true
  }

  double() {
    if (!this.canDouble()) return false
    const hand = this.currentHand
    hand.bet *= 2
    hand.doubled = true
    hand.cards.push(this.draw())
    hand.done = true
    this.advance()
    return true
  }

  split() {
    if (!this.canSplit()) return false
    const hand = this.currentHand
    const moved = hand.cards.pop()
    const extra = {
      cards: [moved],
      bet: hand.bet,
      done: false,
      doubled: false,
      split: true,
      result: null,
      payout: 0,
    }
    hand.split = true
    hand.cards.push(this.draw())
    extra.cards.push(this.draw())
    this.hands.splice(this.active + 1, 0, extra)

    const aces = cardValue(hand.cards[0]) === 11
    if (aces && this.rules.splitAcesOneCard) {
      hand.done = true
      extra.done = true
      this.advance()
    } else if (handValue(hand.cards).total === 21) {
      hand.done = true
      this.advance()
    } else {
      this.phase = 'player'
    }
    return true
  }

  advance() {
    const next = this.hands.findIndex((hand) => !hand.done)
    if (next === -1) {
      this.phase = 'dealer'
      const live = this.hands.some((hand) => !this.isBust(hand) && !isBlackjack(hand.cards))
      if (live) this.playDealer()
      this.settle()
      return
    }
    this.active = next
    this.phase = 'player'
  }

  isBust(hand) {
    return handValue(hand.cards).total > 21
  }

  playDealer() {
    for (let guard = 0; guard < 20; guard++) {
      const value = handValue(this.dealer)
      const standsSoft17 = value.total === 17 && value.soft && this.rules.dealerStandsSoft17
      if (value.total > 17 || (value.total === 17 && !standsSoft17)) break
      if (value.total < 17) this.dealer.push(this.draw())
    }
  }

  settle() {
    this.phase = 'done'
    const dealerValue = handValue(this.dealer)
    const dealerBlackjack = isBlackjack(this.dealer)
    const dealerBust = dealerValue.total > 21

    let returns = 0
    for (const hand of this.hands) {
      const value = handValue(hand.cards)
      const bust = value.total > 21
      const natural = !hand.split && isBlackjack(hand.cards)
      let result = 'lose'
      let payout = 0

      if (bust) {
        result = 'bust'
      } else if (natural) {
        if (dealerBlackjack) {
          result = 'push'
          payout = hand.bet
        } else {
          result = 'blackjack'
          payout = hand.bet + hand.bet * this.rules.blackjackPays
        }
      } else if (dealerBlackjack) {
        result = 'lose'
      } else if (dealerBust) {
        result = 'win'
        payout = hand.bet * 2
      } else if (value.total > dealerValue.total) {
        result = 'win'
        payout = hand.bet * 2
      } else if (value.total === dealerValue.total) {
        result = 'push'
        payout = hand.bet
      }

      hand.result = result
      hand.payout = Math.round(payout)
      returns += hand.payout
    }

    const insuranceReturn = dealerBlackjack ? Math.round(this.insurance * (1 + this.rules.insurancePays)) : 0
    if (this.insurance > 0) {
      this.lastInsuranceResult = dealerBlackjack ? 'won' : 'lost'
    }

    this.settlement = {
      totalReturn: returns + insuranceReturn,
      handReturns: returns,
      insuranceReturn,
      insuranceStake: this.insurance,
      dealerBlackjack,
      dealerTotal: dealerValue.total,
      dealerBust,
    }
    return this.settlement
  }
}
