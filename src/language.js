// The index selects the evidence. The model answers the user's actual question.
export function planQA(question, result, context) {
  const temporal = result.tool === "Temporal comparison";
  const rule = /\b(alerts?|trigger\w*|rules?|dwell\w*)\b/i.test(question);
  const imageQuestion =
    temporal || rule
      ? "Describe the visible activity in this single selected frame."
      : question;
  const evidence = context.evidence
    .filter((f) => !result.refs.length || result.refs.includes(f.id))
    .slice(0, temporal ? 1 : result.refs.length ? 4 : 6);
  if (!evidence.length) return { imageQuestion };
  const lookup = {
    source: result.tool,
    record:
      result.tool === "Help"
        ? "Only a sample of the video is available."
        : result.text,
  };
  if (temporal)
    lookup.constraint =
      "The time offset is already applied. Describe the selected frame only.";
  if (rule)
    lookup.constraint =
      "Explain only the recorded alert rule and its measurements. Visual details cannot establish the trigger.";
  if (result.tool === "Evidence limits")
    lookup.constraint =
      "Explain why the requested inference cannot be verified.";
  return {
    imageQuestion,
    input: {
      question: temporal ? imageQuestion : question,
      evidence,
      recent: temporal ? [] : context.recent,
      lookup,
    },
  };
}

// Track numbers (e.g. "Person #2") are a separate namespace from frame IDs.
export function citedFrames(answer) {
  const text = answer.replace(
    /\b(?:person|people|track|object|car|truck|vehicle|bus|motorcycle|bicycle|van|alert)\s*#\d+/gi,
    "",
  );
  return [...text.matchAll(/(?:#|frame\s+)(\d+)/gi)].map((m) => Number(m[1]));
}
