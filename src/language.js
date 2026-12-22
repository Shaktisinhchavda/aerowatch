// Resolve time, counts and alert causes in the index before asking for interpretation.
const describe = "Describe the visible activity in this single selected frame.";
export function planQA(question, result, context) {
  const temporal = result.tool === "Temporal comparison";
  const measured =
    /\b(alerts?|trigger\w*|rule\w*|how many|how long|how often|count|when|battery|altitude|duration|timestamp|what time)\b/i.test(
      question,
    );
  const imageQuestion = temporal || measured ? describe : question;
  const evidence = context.evidence
    .filter((f) => !result.refs.length || result.refs.includes(f.id))
    .slice(0, temporal ? 1 : result.refs.length ? 3 : 6);
  if (
    !evidence.length ||
    result.tool === "Evidence limits" ||
    (!temporal && (measured || (!result.refs.length && result.tool !== "Help")))
  )
    return { imageQuestion };
  return {
    imageQuestion,
    input: {
      question: imageQuestion,
      evidence,
      recent: temporal ? [] : context.recent,
      lookup: temporal ? evidence[0].observation : result.text,
    },
  };
}
