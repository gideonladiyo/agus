const OPTION_TYPE = { STRING: 3, INTEGER: 4 };

const option = (type, name, description, extra = {}) => ({
  type,
  name,
  description,
  required: true,
  ...extra,
});
const seconds = (name, label) => option(OPTION_TYPE.INTEGER, name, `${label} clear time in seconds`);
const totalOptions = [
  seconds("knight", "Knight"),
  seconds("chaos", "Chaos"),
  seconds("hell", "Hell"),
];
const scoreOptions = [
  option(OPTION_TYPE.STRING, "difficulty", "Difficulty", {
    choices: ["knight", "chaos", "hell"].map((value) => ({
      name: value[0].toUpperCase() + value.slice(1),
      value,
    })),
  }),
  option(OPTION_TYPE.INTEGER, "time", "Clear time in seconds"),
];

const command = (name, description, options = []) => ({
  type: 1,
  name,
  description,
  options,
  contexts: [0], // hanya di server, bukan DM
});

export const commands = [
  command("help", "Show the list of available commands"),
  command("predwz", "Show the Warzone & PPC prediction from JP server"),
  command("wztest", "Update Warzone sheet and re-render the JP Warzone & PPC Prediction"),
  command("ulttotal", "Calculate the total Ultimate PPC score from three clear times", totalOptions),
  command("ult", "Show the Ultimate PPC score for a difficulty and clear time", scoreOptions),
  command("comparetotal", "Compare the total scores of two or more PPC runs", [
    option(OPTION_TYPE.STRING, "runs", "Runs formatted as: Knight Chaos Hell vs Knight Chaos Hell"),
  ]),
  command("advtotal", "Calculate the total Advanced PPC score from three clear times", totalOptions),
  command("adv", "Show the Advanced PPC score for a difficulty and clear time", scoreOptions),
  command("ib", "Calculate the Intensive Battle score using a timer and buff", [
    option(OPTION_TYPE.INTEGER, "timer", "Clear time in seconds"),
    option(OPTION_TYPE.INTEGER, "buff", "Buff bonus", {
      choices: [
        { name: "15.5% Bonus", value: 1 },
        { name: "25% Bonus", value: 2 },
      ],
    }),
  ]),
  command("boss", "Show boss stats or list available bosses", [
    option(OPTION_TYPE.STRING, "name", "Boss slug, or `list` to show available bosses"),
  ]),
  command("bossib", "Show Intensive Battle boss stats or list available bosses", [
    option(OPTION_TYPE.STRING, "name", "Boss slug, or `list` to show available bosses"),
  ]),
  command("team", "Show a Meta or F2P team list, or a team for an element and mode", [
    option(OPTION_TYPE.STRING, "target", "Team element, or meta/f2p for a full list"),
    option(OPTION_TYPE.STRING, "mode", "Team mode (required when target is an element)", {
      required: false,
    }),
  ]),
];
