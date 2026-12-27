/** Match the request, never rewrite the words sent to the draft. */
export function keepTaskLabel(text: string) {
  const request = text.trim().toLowerCase().replace(/\s+/g, " ");
  const english = request
    .replace(/^(?:hi|hey|ok|okay|tomorrow at \d{1,2}(?::\d\d)?(?: ?[ap]m)?)[, ]+/, "")
    .replace(/^(?:please|pls)[, ]+/, "")
    .replace(/^(?:can|could|would|will) you (?:please )?/, "");
  if (/^(?:remind me (?:what|why|how|who|where|when)\b|add (?:more detail|a joke)|put it simply|note that\b|schedule feels\b)/.test(english))
    return null;
  if (/^(?:remind me|set (?:a reminder|an alarm|reminder)|i need a reminder|don['’]t let me forget|create a task|add|put|schedule|note)(?: |: ?)\S/.test(english))
    return "Keep as a task";

  const hebrew = request.replace(/^(?:היי|בבקשה)[, ]+/, "");
  if (/^(?:שימי לב|שים לב|רשמי וברור|(?:(?:אפשר|תוכל|תוכלי) להזכיר|תזכירי?) לי (?:מה|למה|איך|מי|איפה|מתי) )/.test(hebrew))
    return null;
  if (/^(?:(?:אפשר|תוכל|תוכלי) (?:להזכיר לי|להוסיף)|תזכירי? לי|הזכר לי|הזכירי לי|תוסיפי|תוסיף|הוסף|הוסיפי|שים|שימי|ת?קבעי?|תזמן|תזמני|ת?רשמי|ת?רשום) \S/.test(hebrew))
    return "לשמור כמשימה";
  return null;
}
