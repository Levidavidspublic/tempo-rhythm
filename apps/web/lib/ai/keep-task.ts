/** Match a direct request at the start. Only the label is derived from it. */
export function keepTaskLabel(text: string) {
  const request = text.trimStart();
  if (/^(?:please[, ]+)?(?:(?:can|could|would|will) you (?:please )?)?(?:remind me|set a reminder|add|put|schedule|note)\s+\S/i.test(request))
    return "Keep as a task";
  if (/^(?:בבקשה[, ]+)?(?:תזכירי? לי|הזכר לי|הזכירי לי|תוסיפי|תוסיף|הוסף|הוסיפי|שים|שימי|תקבעי?|תזמן|תזמני|ת?רשמי|ת?רשום)\s+\S/.test(request))
    return "לשמור כמשימה";
  return null;
}
