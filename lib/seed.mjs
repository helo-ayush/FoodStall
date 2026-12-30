// Starting data. `seed(true)` fills the local demo with a believable fortnight
// of trade; `seed(false)` is the empty shell a real stall starts with.
import { day, shift, defaults } from "./model.mjs";
import { bill, defaultSelection, price } from "./pricing.mjs";

export const DATA_VERSION = 2;

export const defaultSettings = () => ({
  name: "Daily Routine",
  hindi: "डेली रूटीन",
  tagline: "Roz ka swaad, ghar jaisa",
  location: "Stall 4, opposite Metro Gate 2",
  phone: "",
  logo: "",
  announcement: "",
  receiptNote: "Dhanyavaad! Phir aana.",
  categories: [
    { id: "chai", name: "Chai & Coffee", hindi: "चाय", icon: "chai" },
    { id: "chaat", name: "Snacks & Chaat", hindi: "नाश्ता", icon: "samosa" },
    { id: "rolls", name: "Rolls & Sandwiches", hindi: "रोल", icon: "roll" },
    { id: "bowls", name: "Bowls & Maggi", hindi: "बाउल", icon: "bowl" },
    { id: "coolers", name: "Coolers", hindi: "ठंडा", icon: "glass" },
    { id: "sweets", name: "Sweet Tooth", hindi: "मीठा", icon: "sweet" },
  ],
  hours: Array.from({ length: 7 }, () => ({
    open: "00:00",
    close: "23:59",
    off: false,
  })),
  paused: false,
  pauseNote: "",
  types: { eat: true, take: true },
  tables: 0,
  packing: { mode: "unit", amount: 5 },
  bagFee: 0,
  packingCap: 0,
  payments: { online: true, counter: true },
  upi: "dailyroutine@upi",
  payee: "Daily Routine",
  roundOff: true,
  stackCoupons: false,
  prepPerOrder: 3,
  customerCancel: true,
  notifyReady: true,
  sound: true,
  unpaidOrders: 2,
  maxPieces: 20,
});

const option = (id, name, amount = 0, extra = {}) => ({
  id,
  name,
  price: amount,
  available: true,
  default: false,
  ...extra,
});
const group = (id, name, kind, required, max, options) => ({
  id,
  name,
  kind,
  required,
  max,
  options,
});

const starterGroups = () => [
  group("sugar", "Sugar", "one", true, 1, [
    option("sugar-none", "No sugar"),
    option("sugar-less", "Less sugar"),
    option("sugar-reg", "Regular", 0, { default: true }),
    option("sugar-more", "Extra sweet"),
  ]),
  group("spice", "Spice level", "one", true, 1, [
    option("spice-mild", "Mild"),
    option("spice-med", "Medium", 0, { default: true }),
    option("spice-hot", "Spicy"),
    option("spice-teekha", "Teekha (extra hot)"),
  ]),
  group("chai-extra", "Chai extras", "many", false, 3, [
    option("chai-adrak", "Adrak (ginger)", 5),
    option("chai-elaichi", "Elaichi", 5),
    option("chai-badi", "Bada glass", 10),
  ]),
  group("chutney", "Chutneys", "many", false, 3, [
    option("chut-mint", "Mint chutney", 0, { default: true }),
    option("chut-imli", "Imli chutney", 0, { default: true }),
    option("chut-garlic", "Garlic chutney"),
    option("chut-more", "Extra katori", 10),
  ]),
  group("chaat-top", "Toppings", "many", false, 0, [
    option("top-chole", "Chole on top", 30),
    option("top-dahi", "Sweet dahi", 20),
    option("top-sev", "Nylon sev", 10),
  ]),
  group("vada-extra", "Make it loaded", "many", false, 0, [
    option("vada-butter", "Amul butter", 10),
    option("vada-cheese", "Cheese slice", 20),
    option("vada-mirchi", "Fried green chilli"),
    option("vada-double", "Double vada", 20),
  ]),
  group("cheese", "Extras", "many", false, 0, [
    option("x-cheese", "Extra cheese", 30),
    option("x-paneer", "Extra paneer", 50),
    option("x-mayo", "Mayo", 10),
    option("x-butter", "Butter toast", 15),
  ]),
  group("leave-out", "Leave out", "many", false, 0, [
    option("no-onion", "No onion"),
    option("no-tomato", "No tomato"),
    option("no-coriander", "No coriander"),
  ]),
  group("bread", "Bread", "one", true, 1, [
    option("bread-white", "White", 0, { default: true }),
    option("bread-brown", "Brown", 10),
    option("bread-multi", "Multigrain", 15),
  ]),
  group("base", "Pick your base", "one", true, 1, [
    option("base-jeera", "Jeera rice", 0, { default: true }),
    option("base-herb", "Herb rice"),
    option("base-millet", "Millet", 20),
  ]),
  group("maggi-add", "Add to your Maggi", "many", false, 0, [
    option("mg-cheese", "Cheese", 25),
    option("mg-veg", "Loaded veggies", 15),
    option("mg-butter", "Butter tadka", 10),
  ]),
  group("dips", "Dips", "many", false, 2, [
    option("dip-cheese", "Cheese dip", 25),
    option("dip-mayo", "Tandoori mayo", 20),
    option("dip-peri", "Extra peri peri", 0),
  ]),
  group("soda", "Flavour", "one", true, 1, [
    option("soda-sweet", "Meetha", 0, { default: true }),
    option("soda-salt", "Namkeen"),
    option("soda-mix", "Mix"),
  ]),
  group("cold-top", "Make it special", "many", false, 0, [
    option("cold-icecream", "Ice cream scoop", 30),
    option("cold-shot", "Extra coffee shot", 20),
    option("cold-choco", "Chocolate drizzle", 15),
  ]),
  group("lassi-top", "Lassi toppers", "many", false, 0, [
    option("las-nuts", "Dry fruits", 25),
    option("las-kesar", "Kesar", 20),
    option("las-malai", "Malai on top", 15),
  ]),
  group("sweet-top", "On top", "many", false, 0, [
    option("sw-scoop", "Vanilla scoop", 40),
    option("sw-fudge", "Hot fudge", 20),
    option("sw-nuts", "Roasted nuts", 25),
  ]),
];

// [id, name, hindi, category, price, offer, image, prep, addons, packing, stock, flags, description]
const starterProducts = [
  [
    "chai",
    "Masala Chai",
    "मसाला चाय",
    "chai",
    20,
    0,
    "/food/1.webp",
    3,
    ["sugar", "chai-extra"],
    ["unit", 5],
    0,
    { best: true, featured: true },
    "Kadak chai brewed to order with our house masala.",
  ],
  [
    "coffee",
    "Cold Coffee",
    "कोल्ड कॉफ़ी",
    "chai",
    99,
    0,
    "/food/3.webp",
    4,
    ["sugar", "cold-top"],
    ["default", 0],
    0,
    {},
    "Thick, chilled and finished with chocolate and cream.",
  ],
  [
    "samosa",
    "Punjabi Samosa",
    "पंजाबी समोसा",
    "chaat",
    40,
    0,
    "/food/10.webp",
    3,
    ["chutney", "chaat-top"],
    ["line", 5],
    80,
    { best: true },
    "Two flaky samosas stuffed with spiced potato and peas.",
  ],
  [
    "vadapav",
    "Mumbai Vada Pav",
    "वड़ा पाव",
    "chaat",
    35,
    0,
    "/food/6.webp",
    4,
    ["spice", "vada-extra"],
    ["unit", 3],
    0,
    { fresh: true, featured: true },
    "Hot batata vada in a soft pav with dry garlic chutney.",
  ],
  [
    "fries",
    "Peri Peri Fries",
    "पेरी पेरी फ्राइज़",
    "chaat",
    89,
    0,
    "/food/4.webp",
    6,
    ["dips"],
    ["default", 0],
    0,
    {},
    "Crisp golden fries tossed in peri peri masala.",
  ],
  [
    "roll",
    "Paneer Kathi Roll",
    "पनीर काठी रोल",
    "rolls",
    139,
    0,
    "/food/7.webp",
    8,
    ["spice", "cheese", "leave-out"],
    ["default", 0],
    0,
    { best: true },
    "Tawa paneer, onion and peppers rolled in a flaky paratha.",
  ],
  [
    "sandwich",
    "Bombay Grilled Sandwich",
    "बॉम्बे सैंडविच",
    "rolls",
    119,
    0,
    "/food/2.webp",
    7,
    ["bread", "cheese", "leave-out"],
    ["default", 0],
    0,
    {},
    "Green chutney, cheese and vegetables, pressed till crisp.",
  ],
  [
    "bowl",
    "Paneer Tikka Bowl",
    "पनीर टिक्का बाउल",
    "bowls",
    199,
    159,
    "/food/0.webp",
    10,
    ["base", "spice", "cheese", "leave-out"],
    ["line", 15],
    25,
    { featured: true },
    "Smoky paneer, fragrant rice, crunchy salad and mint chutney.",
  ],
  [
    "maggi",
    "Masala Maggi",
    "मसाला मैगी",
    "bowls",
    60,
    0,
    "/food/8.webp",
    7,
    ["spice", "maggi-add"],
    ["unit", 10],
    0,
    {},
    "The stall classic, cooked soft with peas and masala.",
  ],
  [
    "lassi",
    "Mango Lassi",
    "मैंगो लस्सी",
    "coolers",
    89,
    0,
    "/food/9.webp",
    3,
    ["sugar", "lassi-top"],
    ["default", 0],
    0,
    { fresh: true, featured: true },
    "Thick curd churned with sweet mango and cardamom.",
  ],
  [
    "nimbu",
    "Nimbu Soda",
    "निम्बू सोडा",
    "coolers",
    45,
    0,
    "/food/12.webp",
    2,
    ["soda"],
    ["unit", 5],
    0,
    {},
    "Fresh lime, soda and black salt over ice.",
  ],
  [
    "brownie",
    "Walnut Brownie",
    "वॉलनट ब्राउनी",
    "sweets",
    99,
    0,
    "/food/11.webp",
    2,
    ["sweet-top"],
    ["default", 0],
    18,
    {},
    "Dense, fudgy and full of toasted walnuts.",
  ],
  [
    "sundae",
    "Chocolate Sundae",
    "चॉकलेट संडे",
    "sweets",
    129,
    0,
    "/food/5.webp",
    3,
    ["sweet-top"],
    ["dinein", 0],
    0,
    {},
    "Three scoops with fudge and brownie crumbs. Melts fast, eat it here.",
  ],
];

export const starterMenu = () =>
  starterProducts.map(
    ([
      id,
      name,
      hindi,
      category,
      amount,
      offer,
      image,
      prep,
      addons,
      [mode, charge],
      stock,
      flags,
      description,
    ]) => ({
      id,
      name,
      hindi,
      category,
      price: amount,
      offer,
      description,
      image,
      prep,
      addons,
      packing: { mode, amount: charge },
      stock,
      allergens: "",
      allowNote: true,
      soldOutOn: "",
      archived: false,
      best: false,
      fresh: false,
      featured: false,
      ...flags,
    }),
  );

export function seed(demo = true) {
  const db = {
    version: DATA_VERSION,
    settings: defaultSettings(),
    rules: defaults.map((r) => ({ ...r })),
    closed: [],
    products: [],
    groups: [],
    offers: [],
    broadcasts: [],
    messages: [],
    plans: [],
    orders: [],
    users: [],
    passes: [],
    intents: [],
  };
  if (!demo) {
    // The sample UPI ID and address belong to nobody, so a real stall starts
    // without them.
    Object.assign(db.settings, { upi: "", payee: "", location: "" });
    return db;
  }

  db.products = starterMenu();
  db.groups = starterGroups();
  const today = day();

  db.offers = [
    {
      id: "of-welcome",
      code: "WELCOME20",
      title: "First order treat",
      kind: "percent",
      value: 20,
      min: 100,
      cap: 60,
      from: "",
      until: "",
      limit: 0,
      once: true,
      firstOnly: true,
      active: true,
      public: true,
    },
    {
      id: "of-chai",
      code: "CHAI10",
      title: "Chai time saver",
      kind: "flat",
      value: 10,
      min: 80,
      cap: 0,
      from: "",
      until: "",
      limit: 0,
      once: false,
      firstOnly: false,
      active: true,
      public: true,
    },
    {
      id: "of-shaam",
      code: "SHAAM15",
      title: "WhatsApp evening special",
      kind: "percent",
      value: 15,
      min: 150,
      cap: 80,
      from: "",
      until: shift(today, 30),
      limit: 200,
      once: true,
      firstOnly: false,
      active: true,
      public: false,
    },
  ];

  const people = [
    ["guest", "Aarav Kumar", "", false],
    ["u1", "Riya Mehta", "9000000001", true],
    ["u2", "Arjun Singh", "9000000002", true],
    ["u3", "Neha Kapoor", "", false],
    ["u4", "Kabir Sharma", "9000000004", false],
    ["u5", "Ananya Rao", "9000000005", true],
    ["u6", "Dev Patel", "9000000006", true],
  ];
  db.users = people.map(([id, name, phone, optIn]) => ({
    id,
    name,
    email: name.split(" ")[0].toLowerCase() + "@example.com",
    phone,
    optIn,
    onboarded: id !== "guest",
  }));

  const menu = db.products.map((p) => p.id);
  // Chai and samosa sell far more often than a sundae.
  const popular = [
    "chai",
    "samosa",
    "chai",
    "vadapav",
    "roll",
    "coffee",
    "bowl",
    "samosa",
    "lassi",
    "chai",
    "maggi",
    "fries",
    "sandwich",
    "nimbu",
    "vadapav",
    "brownie",
    "sundae",
    "roll",
  ];
  const context = {
    products: db.products,
    groups: db.groups,
    settings: db.settings,
  };
  const extra = {
    chai: ["chai-adrak"],
    samosa: ["top-chole"],
    vadapav: ["vada-cheese"],
    roll: ["x-cheese"],
    coffee: ["cold-icecream"],
    bowl: ["x-paneer"],
    maggi: ["mg-cheese"],
    fries: ["dip-cheese"],
    lassi: ["las-nuts"],
  };
  const build = (seedNo, type) => {
    const count = 1 + (seedNo % 3 === 0 ? 1 : 0) + (seedNo % 7 === 0 ? 1 : 0);
    const lines = [];
    for (let k = 0; k < count; k++) {
      let id = popular[(seedNo * 5 + k * 7) % popular.length];
      if (!menu.includes(id) || lines.some((l) => l.id === id)) id = "chai";
      if (lines.some((l) => l.id === id)) continue;
      const product = db.products.find((p) => p.id === id);
      if (type === "take" && product.packing.mode === "dinein") continue;
      const options = defaultSelection(product, db.groups);
      if ((seedNo + k) % 3 === 0 && extra[id]) options.push(...extra[id]);
      const qty = id === "chai" ? 1 + (seedNo % 3) : 1 + (seedNo % 5 === 0);
      lines.push({ id, qty: Number(qty), options, note: "" });
    }
    if (!lines.length)
      lines.push({
        id: "chai",
        qty: 1,
        options: defaultSelection(db.products[0], db.groups),
        note: "",
      });
    return lines;
  };
  const snapshot = (r) => ({
    id: r.product.id,
    name: r.product.name,
    image: r.product.image,
    qty: r.line.qty,
    price: price(r.product),
    options: r.options,
    note: r.line.note,
    unit: r.unit,
    packing: r.packing,
  });

  let n = 0;
  for (let d = 13; d >= 0; d--) {
    const date = shift(today, -d);
    const total = d === 0 ? 14 : 9 + ((d * 5) % 8);
    for (let i = 0; i < total; i++) {
      n++;
      const type = n % 5 < 3 ? "eat" : "take";
      const b = bill(context, build(n, type), { type });
      const open = d === 0 && i >= total - 5;
      const status = !open
        ? "Completed"
        : ["Ready", "Preparing", "Preparing", "New", "New"][i - (total - 5)];
      // Past days are spread from 9 am to 9 pm; today leads up to this minute.
      const created = d
        ? Date.parse(date + "T03:30:00Z") + Math.round((i / total) * 43200000)
        : Date.now() - (total - i) * 4 * 60000;
      const unpaid = open && i === total - 1;
      const who = n % 4 === 0 ? null : "u" + (1 + (n % 6));
      db.orders.unshift({
        id: "o" + n,
        token: i + 1,
        date,
        created,
        customer: who,
        guest: "",
        items: b.rows.map(snapshot),
        subtotal: b.subtotal,
        loyalty: { percent: 0, amount: 0 },
        coupon: null,
        packing: b.packing,
        bagFee: b.bagFee,
        rounding: b.rounding,
        amount: b.amount,
        type,
        table: "",
        note: open && i === total - 2 ? "Please pack chutney separately" : "",
        channel: n % 3 === 0 ? "online" : "counter",
        status,
        paid: !unpaid,
        method: unpaid ? "Counter" : ["UPI", "Cash", "UPI", "Card"][n % 4],
        reference: "",
        refund: "",
        times:
          status === "Completed"
            ? { Completed: created + 600000 }
            : status === "New"
              ? {}
              : { [status]: created + 120000 },
      });
    }
  }

  const planRows = [
    [
      "m-chai",
      "Chai & Samosa Evenings",
      1499,
      "16:00",
      "19:00",
      ["chai", "samosa"],
    ],
    ["m-bowl", "Daily Paneer Bowl", 3999, "12:00", "15:00", ["bowl"]],
    ["m-roll", "Roll & Lassi Lunch", 5499, "12:30", "16:00", ["roll", "lassi"]],
  ];
  db.plans = planRows.map(([id, name, amount, from, to, items]) => ({
    id,
    name,
    amount,
    from,
    to,
    duration: 30,
    active: true,
    items: items.map((x) => ({ id: x, qty: 1 })),
  }));
  db.passes = db.plans.map((p, i) => ({
    ...p,
    id: "s" + i,
    plan: p.id,
    customer: "u" + (i + 1),
    items: p.items.map((it) => {
      const product = db.products.find((x) => x.id === it.id);
      return {
        ...it,
        name: product.name,
        image: product.image,
        price: price(product),
      };
    }),
    date: shift(today, -6),
    created: Date.now() - 6 * 86400000,
    start: shift(today, -5),
    end: shift(today, 24),
    collected: [5, 4, 2, 1]
      .map((back) => shift(today, -back))
      .concat(i === 0 ? [today] : []),
    credits: [],
    method: "UPI",
    paid: true,
  }));

  db.broadcasts = [
    {
      id: "b0",
      created: Date.now() - 3 * 86400000,
      audience: "all",
      message:
        "Hi {name}! Shaam ki chai is waiting at {stall}. Use {code} for 15% off today.",
      code: "SHAAM15",
      sent: 4,
      failed: 0,
    },
  ];
  return db;
}
