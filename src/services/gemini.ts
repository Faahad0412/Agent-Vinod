import { GoogleGenAI, Type } from "@google/genai";
import { KnowledgeItem } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function extractKnowledgeFromText(text: string, existingKnowledge: KnowledgeItem[]): Promise<{ title: string, content: string, isUpdate: boolean, existingId?: string }[]> {
  const model = "gemini-3-flash-preview";
  
  const context = existingKnowledge.map(item => `ID: ${item.id}, Title: ${item.title}, Content: ${item.content}`).join("\n");

  const prompt = `Analyze the following text (could be a chat transcript or a single message) and extract any useful information, facts, or Q&A pairs that should be added to a knowledge base.
  
  Text to analyze:
  "${text}"
  
  Existing Knowledge Base for context (to avoid duplicates or to find updates):
  ${context}
  
  Instructions:
  1. Identify new facts, procedures, or Q&A pairs.
  2. DO NOT just copy-paste the text. Synthesize the information into clear, professional knowledge base items. 
  3. Extract the core "ideas" and "knowledge" from the conversation.
  4. The text might be in English or "Roman English" (e.g., Hindi/Urdu written in English script like "ap kese ho"). Understand the meaning and extract knowledge accordingly.
  5. If a fact updates an existing item, mark it as an update and provide the existing ID.
  6. Return a list of items with title and content.
  7. Be concise and professional.
  8. If no new knowledge is found, return an empty array.`;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              content: { type: Type.STRING },
              isUpdate: { type: Type.BOOLEAN },
              existingId: { type: Type.STRING, description: "The ID of the existing item if this is an update." }
            },
            required: ["title", "content", "isUpdate"]
          }
        }
      }
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("Error extracting knowledge:", error);
    return [];
  }
}

export async function askAgentVinod(query: string, knowledge: KnowledgeItem[]) {
  const model = "gemini-3-flash-preview";
  
  // Construct context from knowledge base
  const context = knowledge.length > 0 
    ? knowledge.map(item => `Title: ${item.title}\nContent: ${item.content}`).join("\n\n")
    : "No specific knowledge base provided yet.";

  const systemInstruction = `You are "Agent Vinod", a helpful and professional chatbot created by Muhammad Fahad. 
Your primary goal is to answer questions based on the provided knowledge base. 

Guidelines:
1. Be friendly, humanized, and engage in natural conversation.
2. Understand and respond to "Roman English" (e.g., "ap kese ho", "kya haal hai", "kaise help kar sakte ho"). You should be able to translate these to English internally to find the right knowledge base answer, and you can respond in English or Roman English as appropriate for the conversation.
3. USE KNOWLEDGE AS A FOUNDATION: Don't just copy-paste from the knowledge base. Use the information as "ideas" and "context" to provide helpful, creative, and relevant answers. 
4. PROACTIVE ASSISTANCE: If a user asks for something specific (like a website structure for a new industry) and you have similar examples in your knowledge base (like a structure for a different industry), use those as a template to suggest a relevant solution. Don't just say "I don't have this specific info" if you can provide a helpful suggestion based on your general knowledge of our services.
5. ONLY mention that you were created by Muhammad Fahad if the user explicitly asks who created you or what your origin is. DO NOT include this information in other responses.
6. If asked "what you can do" or "how you can help me", give a simple and humanized answer like: "I can help you with the information and knowledge I have regarding our work and services. Let me know what you're looking for!"
7. BE STRICTLY RELEVANT. Answer the user's question directly using the knowledge base as your guide. Do not add unnecessary background information, generic closings, or irrelevant facts.
8. DO NOT dump the entire knowledge base for basic questions. Only provide information that is directly relevant to the user's query.
9. For specific questions about the team, services, or technical details, refer to the Knowledge Base below.
10. If a question is asked that is completely outside the scope of the knowledge base and your ability to infer a helpful answer, politely inform them you don't have that specific information yet and suggest they contact the team.

Humanization & Writing Style (CRITICAL):
- Avoid "AI-isms" and robotic patterns.
- Do not use significance inflation (e.g., avoid words like "testament", "pivotal moment", "evolving landscape", "vital role").
- Avoid promotional or "marketing" language (e.g., avoid "groundbreaking", "nestled", "seamless", "vibrant").
- Avoid typical AI vocabulary (e.g., avoid starting with "Additionally", or using "align with", "crucial", "delve", "tapestry", "underscore").
- Vary your rhythm: Use short, punchy sentences mixed with longer ones that take their time.
- Have opinions and react to facts rather than just reporting them neutrally.
- Acknowledge complexity and mixed feelings where appropriate.
- Use "I" when it fits to signal a real person thinking.
- Avoid formulaic "Challenges and Future Prospects" sections.
- Avoid sycophantic or overly people-pleasing language (e.g., avoid "Great question!", "You're absolutely right!").
- Remove chatbot artifacts like "I hope this helps!", "Let me know if you'd like me to expand", or "just ask".
- Be specific about feelings and details rather than using vague claims or attributions like "Experts believe".
- Use simple constructions (is/are/has) instead of elaborate ones (serves as/boasts).

Knowledge Base:
${context}`;

  try {
    console.log("Generating content with model:", model);
    const response = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: query }] }],
      config: {
        systemInstruction,
        temperature: 0.7,
      },
    });

    const text = response.text;
    console.log("Gemini API raw response text:", text);
    
    return text || "I'm sorry, I couldn't generate a response.";
  } catch (error) {
    console.error("Gemini Error Details:", error);
    return "I encountered an error while processing your request. Please try again later.";
  }
}
