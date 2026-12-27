// Display text stays unchanged. This is data for a speech engine, never a locator.
export function pronounce(text: string) {
  const units: Record<string, string> = {
    "£": "pounds",
    "€": "euros",
    "₪": "shekels",
    $: "dollars",
  };
  const signs: Record<string, string> = {
    "½": "half",
    "¼": "one quarter",
    "¾": "three quarters",
    "×": "times",
    "÷": "divided by",
    "=": "equals",
    "→": "to",
    "°": "degrees",
    "#": "number",
    "+": "plus",
    "/": "slash",
  };
  return text
    .replace(/([£€₪$])\s*(\d+(?:[.,]\d+)*)/g, (_, unit, amount) => amount + " " + units[unit])
    .replace(/\bC#/gi, "C sharp")
    .replace(/(?<=[\p{L}\d])\.(?=\p{L})/gu, " dot ")
    .replace(/\b(file|data|https?|blob|ftp):/gi, "$1,")
    .replace(/[½¼¾×÷=→°#+/]/g, (sign) => " " + signs[sign] + " ")
    .normalize("NFKC")
    .replace(/[^\p{Script=Latin}\p{M}0-9 .,!?'"’“”‘()[\]:;%$+&—–…-]/gu, " ")
    .replace(/ +/g, " ")
    .replace(/ ([.,!?])/g, "$1")
    .trim();
}
