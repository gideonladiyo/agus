import advanced from "../../data/adv.csv";
import ultimate from "../../data/ult.csv";
import { createApp } from "./app.js";
import { createScores } from "./scores.js";

export default createApp(createScores({ ultimate, advanced }));
