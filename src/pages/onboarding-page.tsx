import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Star,
  Target,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { SkipToMainLink } from "@/components/ui/skip-link";
import { useOnboardingStore } from "@/features/onboarding/use-onboarding-store";
import { cn } from "@/lib/cn";

const STEP_ICON_COLOR = "bg-sahara-primary-light text-sahara-primary";

const steps = [
  {
    title: "Welcome to Deep Work",
    subtitle: "A sanctuary for your focus.",
    description:
      "Kairos-Pomodoro is designed to help you reclaim your attention and achieve flow state through intentional focus sessions.",
    icon: Star,
  },
  {
    title: "The Focus Rhythm",
    subtitle: "25 minutes of pure intent.",
    description:
      "We use a refined pomodoro technique. Focus for 25 minutes, then take a 5 minute breath. Every 4 sessions, enjoy a longer rest.",
    icon: Zap,
  },
  {
    title: "Curate Your Day",
    subtitle: "Tasks with purpose.",
    description:
      "Link your focus sessions directly to tasks. Track your progress and see your productivity grow over time.",
    icon: Target,
  },
  {
    title: "Insights & Growth",
    subtitle: "Data that empowers.",
    description:
      "Visualize your focus distribution and build a streak. Consistency is the key to mastering deep work.",
    icon: Clock,
  },
];

export function OnboardingPage() {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const markComplete = useOnboardingStore((s) => s.markComplete);

  const currentStep = steps[step];

  const completeOnboarding = async () => {
    await markComplete();
    navigate("/");
  };

  return (
    <div className="h-dvh overflow-y-auto bg-sahara-bg flex justify-center kairos-safe-frame kairos-safe-frame-lg">
      <SkipToMainLink />
      <main
        id="main-content"
        tabIndex={-1}
        className="max-w-3xl md:max-w-4xl w-full my-auto grid grid-cols-1 md:grid-cols-2 bg-sahara-surface rounded-3xl md:rounded-3xl shadow-2xl shadow-sahara-primary/10 overflow-hidden border border-sahara-border/20 min-h-auto md:min-h-150 outline-none"
      >
        {/* Left Side: Brand — full-width on mobile, half on desktop */}
        <div className="bg-sahara-primary p-6 sm:p-10 md:p-16 flex flex-col justify-between text-sahara-on-primary relative order-last md:order-first">
          <div className="absolute inset-0 opacity-10 pointer-events-none hidden md:block">
            <div className="absolute top-[-10%] right-[-10%] w-[60%] h-[60%] rounded-full border-40 border-white"></div>
            <div className="absolute bottom-[10%] left-[-20%] w-[80%] h-[80%] rounded-full border-20 border-white"></div>
          </div>

          <div>
            <h1 className="font-serif text-2xl md:text-4xl tracking-tight mb-1 md:mb-2">
              Kairos-Pomodoro
            </h1>
            <p className="text-sm md:text-sm tracking-widest md:tracking-widest font-bold uppercase opacity-70">
              The Art of Focus
            </p>
          </div>

          <div className="relative z-10 py-4 md:py-0">
            <h2 className="font-serif text-2xl sm:text-3xl md:text-5xl leading-tight mb-3 md:mb-6">
              {currentStep.title}
            </h2>
            <p className="text-sahara-on-primary/80 text-sm md:text-lg font-medium leading-relaxed">
              {currentStep.subtitle}
            </p>
          </div>

          <div className="flex gap-2 md:gap-2">
            {steps.map((s, i) => (
              <div
                key={s.title}
                className={cn(
                  "h-1 rounded-full transition-all duration-300",
                  i === step
                    ? "w-6 md:w-8 bg-sahara-surface"
                    : "w-2 md:w-2 bg-sahara-surface/30",
                )}
              />
            ))}
          </div>
        </div>

        {/* Right Side: Content & Actions */}
        <div className="p-6 sm:p-8 md:p-16 flex flex-col justify-between">
          <div className="flex justify-end">
            <Button
              variant="link"
              intent="default"
              size="xs"
              className="text-xs md:text-xs tracking-widest uppercase max-sm:min-h-11 max-sm:px-3"
              onClick={() => completeOnboarding()}
            >
              Skip to App
            </Button>
          </div>

          <div className="space-y-5 md:space-y-8">
            <div
              className={cn(
                "w-14 h-14 sm:w-16 sm:h-16 md:w-20 md:h-20 rounded-2xl md:rounded-3xl flex items-center justify-center shadow-lg shadow-sahara-primary/10",
                STEP_ICON_COLOR,
              )}
            >
              <currentStep.icon className="w-7 h-7 sm:w-8 sm:h-8 md:w-10 md:h-10" />
            </div>

            <div className="space-y-3 md:space-y-4">
              <h3 className="font-serif text-xl sm:text-2xl md:text-3xl text-sahara-text">
                {currentStep.title}
              </h3>
              <p className="text-sm md:text-base text-sahara-text-secondary leading-relaxed">
                {currentStep.description}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-5 md:pt-8 border-t border-sahara-border/10 mt-5 md:mt-0">
            <Button
              variant="ghost"
              size="sm"
              intent="default"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
              className={cn(
                "gap-2 md:gap-2 text-xs md:text-xs tracking-widest max-sm:min-h-11",
                step === 0 && "text-sahara-border",
              )}
            >
              <ChevronLeft className="w-4 h-4 md:w-4 md:h-4" />
              BACK
            </Button>

            {step === steps.length - 1 ? (
              <Button
                variant="solid"
                intent="sahara"
                size="lg"
                shape="rounded-full"
                onClick={() => completeOnboarding()}
                className="hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-sahara-primary/20 text-xs sm:text-xs tracking-widest font-bold uppercase px-5 md:px-7 py-3 md:py-3 max-sm:min-h-11 transition-all"
              >
                GET STARTED
              </Button>
            ) : (
              <Button
                variant="solid"
                intent="sahara"
                size="md"
                shape="rounded-full"
                onClick={() =>
                  setStep((s) => Math.min(steps.length - 1, s + 1))
                }
                className="gap-2 md:gap-2 shadow-lg shadow-sahara-primary/20 hover:shadow-xl hover:shadow-sahara-primary/30 group text-xs sm:text-xs tracking-widest font-bold uppercase px-5 md:px-7 py-3 md:py-3 max-sm:min-h-11 transition-all"
              >
                CONTINUE
                <ChevronRight className="w-4 h-4 md:w-4 md:h-4 transition-transform group-hover:translate-x-1" />
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
