import { ArrowRight, Terminal } from "lucide-react";
import { auth, signIn } from "@/lib/auth";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { LandingPageContent } from "@/components/landing/LandingPageContent";

export const dynamic = "force-dynamic";

async function signInWithGithub() {
  "use server";
  await signIn("github", { redirectTo: "/dashboard" });
}

export default async function LandingPage() {
  const session = await auth();
  const isAuthenticated = Boolean(session?.user?.id);

  return (
    <div className="w-full sm:block md:block lg:block">
      <LandingPageContent
        isAuthenticated={isAuthenticated}
        signInAction={signInWithGithub}
        brandLogo={<BrandLogo size={32} className="shrink-0" />}
        arrowIcon={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
        terminalIcon={<Terminal className="w-[18px] h-[18px]" aria-hidden="true" />}
        defaultCtaLabels={{
          goToDashboard: "Go to Dashboard",
          continueWithGithub: "Continue with GitHub",
          signInFree: "Sign in with GitHub — Free",
        }}
      />
    </div>
  );
}
