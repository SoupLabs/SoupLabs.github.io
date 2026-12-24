import { PLANS } from "./plans.js";
import { seededRandom } from "./random.js";

export const ORDERS = [
  { name: "coffee", work: 3, chance: 0.6 },
  { name: "latte", work: 6, chance: 0.3 },
  { name: "sandwich", work: 14, chance: 0.1 },
];

export const DEFAULTS = {
  plan: "random",
  seed: 1,
  baristas: 4,
  crowd: 40, // customers per minute before and after the rush
  rush: 1.6, // how many times busier the middle of the shift is
  patience: 25, // seconds a customer will wait before leaving
  trainee: false, // the last barista works at half speed
  breakTime: false, // the first barista steps away during the rush
  watchful: false, // the host notices who is away
  comeBack: false, // customers who leave try again
  lineLimit: 0, // turn people away when a line is this long (0 = never)
  shift: 180,
};

const TICK = 0.1;
const RETURN_AFTER = 6;
const MAX_VISITS = 3;

/** Decide who will arrive and when. Every plan faces exactly the same customers. */
export function makeCustomers({ seed, crowd, rush, shift }) {
  const rng = seededRandom(seed);
  const customers = [];
  let time = 0;
  while (true) {
    const inRush = time >= shift / 3 && time < (shift * 2) / 3;
    const perSecond = (crowd / 60) * (inRush ? rush : 1);
    time += -Math.log(1 - rng()) / perSecond; // exponential gaps make Poisson arrivals
    if (!(time < shift)) return customers;
    let roll = rng();
    const order = ORDERS.find((o) => (roll -= o.chance) < 0) ?? ORDERS[0];
    customers.push({ id: customers.length, arrives: time, order, visits: 0, status: "coming" });
  }
}

export class Cafe {
  constructor(options = {}) {
    this.config = { ...DEFAULTS, ...options };
    const { baristas, trainee, seed, plan } = this.config;
    if (!Object.hasOwn(PLANS, plan)) throw new Error(`Unknown plan: ${plan}`);
    this.plan = PLANS[plan];
    this.ticks = 0;
    this.customers = makeCustomers(this.config);
    this.arrivals = [...this.customers];
    this.sharedLine = [];
    this.baristas = Array.from({ length: baristas }, (_, id) => ({
      id,
      line: [],
      current: null,
      left: 0,
      away: false,
      speed: trainee && id === baristas - 1 ? 0.5 : 1,
    }));
    // The host's own dice. Kept apart so choices never change who arrives.
    this.hostState = { turn: 0, rng: seededRandom(seed + 1_000_003) };
  }

  get time() {
    return this.ticks * TICK;
  }

  get done() {
    return this.time >= this.config.shift && this.customers.every((c) => c.status === "served" || c.status === "lost");
  }

  /** Advance the café by one tenth of a second. */
  tick() {
    this.ticks++;
    this.#updateBreak();
    while (this.arrivals.length && this.arrivals[0].arrives <= this.time) this.#welcome(this.arrivals.shift());
    this.#loseImpatient(this.sharedLine);
    for (const barista of this.baristas) {
      this.#loseImpatient(barista.line);
      this.#work(barista);
    }
  }

  run() {
    while (!this.done) this.tick();
    return this.summary();
  }

  #updateBreak() {
    const { breakTime, shift } = this.config;
    this.baristas[0].away = breakTime && this.time >= shift / 3 && this.time < (shift * 2) / 3;
  }

  #welcome(customer) {
    const { watchful, lineLimit } = this.config;
    customer.visits++;
    customer.joined = this.time;
    let line = this.sharedLine;
    let limit = lineLimit * this.baristas.length;
    if (this.plan.choose) {
      const present = this.baristas.filter((b) => !b.away);
      const open = watchful && present.length ? present : this.baristas;
      line = this.plan.choose(open, this.hostState).line;
      limit = lineLimit;
    }
    if (lineLimit && line.length >= limit) return this.#leave(customer);
    customer.status = "waiting";
    line.push(customer);
  }

  #loseImpatient(line) {
    // Everyone in a line joined in order, so the longest wait is at the front.
    while (line.length && this.time - line[0].joined >= this.config.patience) this.#leave(line.shift());
  }

  #leave(customer) {
    if (this.config.comeBack && customer.visits < MAX_VISITS) {
      customer.status = "returning";
      customer.arrives = this.time + RETURN_AFTER;
      const spot = this.arrivals.findIndex((c) => c.arrives > customer.arrives);
      this.arrivals.splice(spot === -1 ? this.arrivals.length : spot, 0, customer);
    } else {
      customer.status = "lost";
      customer.finished = this.time;
    }
  }

  #work(barista) {
    if (barista.away) return;
    if (!barista.current) {
      const line = this.plan.choose ? barista.line : this.sharedLine;
      if (!line.length) return;
      barista.current = line.shift();
      barista.current.status = "ordering";
      barista.current.wait = this.time - barista.current.joined;
      barista.left = barista.current.order.work;
    }
    barista.left -= TICK * barista.speed;
    if (barista.left <= 1e-9) {
      barista.current.status = "served";
      barista.current.finished = this.time;
      barista.current = null;
    }
  }

  summary() {
    const served = this.customers.filter((c) => c.status === "served");
    const lost = this.customers.filter((c) => c.status === "lost").length;
    const waits = served.map((c) => c.wait).sort((a, b) => a - b);
    const total = waits.reduce((sum, wait) => sum + wait, 0);
    return {
      served: served.length,
      lost,
      servedShare: served.length + lost ? served.length / (served.length + lost) : 1,
      averageWait: waits.length ? total / waits.length : 0,
      slowWait: waits.length ? waits[Math.ceil(waits.length * 0.95) - 1] : 0,
    };
  }
}

/** Run every plan over the same set of days and average the results. */
export function comparePlans(options, days = 20) {
  return Object.keys(PLANS).map((plan) => {
    const totals = { served: 0, lost: 0, servedShare: 0, averageWait: 0, slowWait: 0 };
    for (let day = 0; day < days; day++) {
      const result = new Cafe({ ...options, plan, seed: (options.seed ?? DEFAULTS.seed) + day }).run();
      for (const key in totals) totals[key] += result[key] / days;
    }
    return { plan, ...totals };
  });
}
