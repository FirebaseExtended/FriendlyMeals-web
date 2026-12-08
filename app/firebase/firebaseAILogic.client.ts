import {
  FinishReason,
  getGenerativeModel,
  Schema,
  ThinkingLevel,
} from "firebase/ai";
import { getFirebaseAI } from "./firebase";
import { getRecipeGenerationSettings } from "./remoteConfig.client";
import type { InstructionStep, NewRecipeInput } from "./data";

const recipeSchema = Schema.object({
  properties: {
    title: Schema.string({
      description: "Appetizing recipe title",
    }),
    ingredients: Schema.array({
      description: "Ingredients with quantities, e.g. '2 ripe bananas, sliced'",
      items: Schema.string(),
    }),
    instructions: Schema.array({
      description: "Ordered cooking steps from prep to serving",
      items: Schema.object({
        properties: {
          title: Schema.string({
            description:
              "Short action heading without step numbers, e.g. 'Make the Spiced Syrup'",
          }),
          content: Schema.string({
            description: "Clear paragraph explaining how to perform this step",
          }),
        },
      }),
    }),
    tags: Schema.array({
      description: "2 to 5 concise category or dietary tags",
      items: Schema.string(),
    }),
    prepTime: Schema.string({
      description: "Short duration, e.g. '10 mins'",
    }),
    cookTime: Schema.string({
      description: "Short duration, e.g. '25 mins'",
    }),
    servings: Schema.string({
      description: "Number of servings only, e.g. '4'",
    }),
  },
});

interface GeneratedRecipePayload extends Omit<NewRecipeInput, "instructions"> {
  instructions?: InstructionStep[];
}

function stripLeadingStepPrefix(title: string): string {
  return title.replace(/^(?:step\s*\d+\s*[:.-]\s*|\d+[.):-]\s+)/i, "").trim();
}

/**
 * Serializes structured cooking steps into deterministic Markdown headings
 * (`### 1. Title\n\nContent`) so `instructions: string` stays 100% compatible
 * with Android/iOS clients and Firestore full-text search.
 */
export function formatInstructionSteps(steps: InstructionStep[]): string {
  return steps
    .map((step) => ({
      title: stripLeadingStepPrefix(step.title),
      content: step.content.trim(),
    }))
    .filter((step) => step.title.length > 0 || step.content.length > 0)
    .map((step, index) => {
      const heading = step.title
        ? `### ${index + 1}. ${step.title}`
        : `### ${index + 1}. Step ${index + 1}`;
      return step.content ? `${heading}\n\n${step.content}` : heading;
    })
    .join("\n\n");
}

/**
 * Calls Gemini directly from the client via Firebase AI Logic to generate a
 * structured JSON recipe matching `recipeSchema`, then formats the steps into
 * Markdown for `instructions: string`.
 */
export async function generateStructuredJsonRecipe(
  ingredients: string,
  cuisineType: string
): Promise<NewRecipeInput> {
  const ai = getFirebaseAI();
  const { model: modelName, systemInstruction } =
    await getRecipeGenerationSettings();

  const model = getGenerativeModel(ai, {
    model: modelName,
    systemInstruction,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: recipeSchema,
      maxOutputTokens: 8192,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const cuisineClause = cuisineType ? ` in the ${cuisineType} cuisine` : "";
  const prompt = `Using the following list of ingredients, create a recipe${cuisineClause}: ${ingredients}.`;

  const result = await model.generateContent(prompt);
  const finishReason = result.response.candidates?.[0]?.finishReason;
  if (finishReason && finishReason !== FinishReason.STOP) {
    throw new Error(`Recipe generation incomplete (${finishReason}).`);
  }
  const parsed = JSON.parse(
    result.response.text()
  ) as Partial<GeneratedRecipePayload>;

  const steps: InstructionStep[] = Array.isArray(parsed.instructions)
    ? parsed.instructions
        .filter(
          (step): step is InstructionStep =>
            Boolean(step) &&
            typeof step.title === "string" &&
            typeof step.content === "string"
        )
        .map((step) => ({
          title: step.title.trim(),
          content: step.content.trim(),
        }))
        .filter((step) => step.title.length > 0 && step.content.length > 0)
    : [];

  if (steps.length === 0) {
    throw new Error("Recipe generation incomplete (no valid cooking steps).");
  }

  return {
    title: parsed.title || "Chef's Special",
    ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
    instructions: formatInstructionSteps(steps),
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    prepTime: parsed.prepTime || "15 mins",
    cookTime: parsed.cookTime || "20 mins",
    servings: parsed.servings || "4",
  };
}
