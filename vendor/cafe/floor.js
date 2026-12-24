const COLORS = { coffee: "#8a5a3b", latte: "#d99a4e", sandwich: "#3f8f7f" };
const COUNTER = 84;

/** Draws the café. The simulation only knows who is in which line; walking is added here. */
export class Floor {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.people = new Map();
  }

  reset() {
    this.people.clear();
  }

  draw(cafe, seconds, instant = false) {
    const ratio = globalThis.devicePixelRatio || 1;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (this.canvas.width !== Math.round(width * ratio) || this.canvas.height !== Math.round(height * ratio)) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.width = width;
    this.height = height;
    this.size = width > 600 ? 13 : 9; // radius of one customer
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.ctx.clearRect(0, 0, width, height);
    this.#drawCounter(cafe);
    this.#place(cafe);
    this.#movePeople(cafe, instant ? 1 : 1 - Math.exp(-seconds * 9));
  }

  #column(cafe, index) {
    return (this.width / cafe.baristas.length) * (index + 0.5);
  }

  #drawCounter(cafe) {
    const { ctx } = this;
    ctx.fillStyle = "#203a5c";
    ctx.fillRect(0, COUNTER - 26, this.width, 18);
    ctx.textAlign = "center";
    ctx.font = "13px system-ui, sans-serif";
    for (const barista of cafe.baristas) {
      const x = this.#column(cafe, barista.id);
      ctx.fillStyle = "#4a5f78";
      const label = barista.away ? "On break" : barista.speed < 1 ? "Trainee" : "";
      ctx.fillText(label, x, 16);
      if (!barista.away) {
        ctx.fillStyle = barista.speed < 1 ? "#7f93aa" : "#203a5c";
        ctx.beginPath();
        ctx.arc(x, 38, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      if (barista.current) {
        const share = 1 - barista.left / barista.current.order.work;
        ctx.fillStyle = "#8ea3ba";
        ctx.fillRect(x - 22, COUNTER - 20, 44, 6);
        ctx.fillStyle = "#ffd27a";
        ctx.fillRect(x - 22, COUNTER - 20, 44 * share, 6);
      }
    }
  }

  /** Work out where everyone should be standing. */
  #place(cafe) {
    const seen = new Set();
    const send = (customer, x, y) => {
      seen.add(customer.id);
      const person = this.people.get(customer.id) ?? { x: this.width / 2, y: this.height + 20 };
      Object.assign(person, { customer, toX: x, toY: y, leaving: false });
      this.people.set(customer.id, person);
    };
    for (const barista of cafe.baristas) {
      const x = this.#column(cafe, barista.id);
      if (barista.current) send(barista.current, x, COUNTER + this.size);
      const room = this.height - COUNTER - 60;
      const gap = Math.min(this.size * 2.8, room / Math.max(1, barista.line.length));
      barista.line.forEach((customer, i) => send(customer, x, COUNTER + this.size * 4.6 + i * gap));
    }
    // The shared line snakes back and forth across the room.
    const step = this.size * 3;
    const perRow = Math.max(1, Math.floor((this.width - 40) / step));
    cafe.sharedLine.forEach((customer, i) => {
      const row = Math.floor(i / perRow);
      const across = row % 2 ? perRow - 1 - (i % perRow) : i % perRow;
      send(customer, 20 + step / 2 + across * step, COUNTER + this.size * 5.5 + row * step);
    });
    for (const [id, person] of this.people) {
      if (seen.has(id) || person.leaving) continue;
      person.leaving = true;
      if (person.customer.status === "served") {
        person.toX = person.x < this.width / 2 ? -30 : this.width + 30;
      } else {
        person.toY = this.height + 30;
      }
    }
  }

  #movePeople(cafe, share) {
    for (const [id, person] of this.people) {
      person.x += (person.toX - person.x) * share;
      person.y += (person.toY - person.y) * share;
      if (person.leaving && Math.hypot(person.toX - person.x, person.toY - person.y) < 8) this.people.delete(id);
      else this.#drawPerson(cafe, person);
    }
  }

  #drawPerson(cafe, { x, y, customer, leaving }) {
    const { ctx } = this;
    ctx.fillStyle = COLORS[customer.order.name];
    ctx.beginPath();
    ctx.arc(x, y, this.size, 0, Math.PI * 2);
    ctx.fill();
    const gaveUp = leaving && customer.status !== "served";
    const waited = customer.status === "waiting" ? (cafe.time - customer.joined) / cafe.config.patience : 0;
    if (!gaveUp && waited <= 0) return;
    ctx.strokeStyle = "#c8372d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, this.size + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (gaveUp ? 1 : waited));
    ctx.stroke();
  }
}
