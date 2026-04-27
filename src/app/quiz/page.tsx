import type { Metadata } from "next";
import HairQuiz from "@/components/quiz/HairQuiz";

export const metadata: Metadata = {
  title: "Hair Loss Assessment | Personalised Treatment Plan",
  description:
    "Complete our 12-step hair loss assessment to receive a personalised treatment plan from certified providers.",
};

export default function QuizPage() {
  return <HairQuiz />;
}
