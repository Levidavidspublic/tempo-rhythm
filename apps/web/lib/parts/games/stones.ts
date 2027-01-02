import { mix, ready } from "./cards";

export default function stones() {
  const choices = ["Round", "Flat", "Pointed"];
  return ready(mix(Array.from({ length: 10 }, () => choices).flat()).map(answer => ({
    prompt: answer, choices, answer, stone: true,
  })), []);
}
