/**
 * Seating plans: how the host decides which line a customer joins.
 * `choose` gets the open baristas and returns one of them.
 * These are the same rules that load balancers use to pick a server.
 */
const lineLength = (barista) => barista.line.length + (barista.current ? 1 : 0);
const shorter = (a, b) => (lineLength(b) < lineLength(a) ? b : a);
const pick = (list, rng) => list[Math.floor(rng() * list.length)];

export const PLANS = {
  random: {
    name: "Anywhere",
    term: "Random",
    about: "Send each customer to a random line.",
    choose: (open, { rng }) => pick(open, rng),
  },
  turns: {
    name: "Take turns",
    term: "Round robin",
    about: "First line, second line, third line, and around again.",
    choose: (open, state) => open[state.turn++ % open.length],
  },
  peek: {
    name: "Peek at two",
    term: "Power of two choices",
    about: "Look at two random lines and pick the shorter one.",
    choose: (open, { rng }) => {
      const first = pick(open, rng);
      const others = open.filter((barista) => barista !== first);
      return others.length ? shorter(first, pick(others, rng)) : first;
    },
  },
  shortest: {
    name: "Shortest line",
    term: "Least connections",
    about: "Check every line and pick the shortest.",
    choose: (open) => open.reduce(shorter),
  },
  shared: {
    name: "One big line",
    term: "Shared queue",
    about: "Everyone waits together. The next free barista takes the next person.",
    choose: null, // Nobody is assigned a line, so there is nothing to choose.
  },
};
