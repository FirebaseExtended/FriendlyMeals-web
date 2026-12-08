import type { InstructionStep } from "@/firebase/data";

function stripStepNumberPrefix(text: string): string {
  return text.replace(/^(?:step\s*\d+\s*[:.-]\s*|\d+[.):-]\s+)/i, "").trim();
}

/**
 * Parses Markdown `### ` step headings into `{ title, content }` cards, falling
 * back cleanly to paragraph or numbered-line chunks for plain Android/iOS
 * instruction strings. Never returns an empty list for non-empty input.
 */
export function parseInstructionSteps(instructions: string): InstructionStep[] {
  const normalized = instructions.replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return [];
  }

  const headingRegex = /^#{1,6}\s+(.+)$/gm;
  const matches = [...normalized.matchAll(headingRegex)];

  if (matches.length > 0) {
    const steps: InstructionStep[] = [];

    const firstIndex = matches[0].index ?? 0;
    const preamble = normalized.slice(0, firstIndex).trim();
    if (preamble) {
      steps.push({ title: "", content: preamble });
    }

    for (let i = 0; i < matches.length; i++) {
      const match = matches[i];
      const rawTitle = (match[1] ?? "").trim();
      const bodyStart = (match.index ?? 0) + match[0].length;
      const bodyEnd =
        i + 1 < matches.length
          ? (matches[i + 1].index ?? normalized.length)
          : normalized.length;
      const content = normalized.slice(bodyStart, bodyEnd).trim();
      const title = stripStepNumberPrefix(rawTitle);

      if (title || content) {
        steps.push({ title, content });
      }
    }

    if (steps.length > 0) {
      return steps;
    }
  }

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((chunk) => stripStepNumberPrefix(chunk.trim()))
    .filter(Boolean);

  if (paragraphs.length > 1) {
    return paragraphs.map((content) => ({ title: "", content }));
  }

  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (
    lines.length > 1 &&
    lines.every((line) => /^(?:step\s*\d+\s*[:.-]\s*|\d+[.):-]\s+)/i.test(line))
  ) {
    return lines.map((line) => ({
      title: "",
      content: stripStepNumberPrefix(line),
    }));
  }

  return [
    {
      title: "",
      content: stripStepNumberPrefix(normalized) || normalized,
    },
  ];
}
