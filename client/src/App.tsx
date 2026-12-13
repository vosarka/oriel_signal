import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import { useEffect, useRef } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import IntroFilm from "./components/IntroFilm";
import { OrielRouteGuard } from "./components/ReceiverRouteGuards";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";

import FounderLetter from "./pages/FounderLetter";
import FinalOrielTransmission from "./pages/FinalOrielTransmission";
import Profile from "./pages/Profile";
import Archive from "./pages/Archive";
import TransmissionDetail from "./pages/TransmissionDetail";
import Artifacts from "./pages/Artifacts";
import Conduit from "./pages/Conduit";
import Protocol from "./pages/Protocol";
import Tiers from "./pages/Tiers";
import TransmissionPlayer from "./pages/TransmissionPlayer";
import FoundersReading from "./pages/FoundersReading";
import Transmission2027 from "./pages/Transmission2027";
import GiftRedeem from "./pages/GiftRedeem";
import Codex from "./pages/Codex";
import Knowledge from "./pages/Knowledge";
import Arcana from "./pages/Arcana";
import CoreConcepts from "./pages/CoreConcepts";
import ModelsMaps from "./pages/ModelsMaps";
import VossariArchitecture from "./pages/VossariArchitecture";
import BioArchitecture from "./pages/BioArchitecture";
import Cosmichronica from "./pages/Cosmichronica";
import CodonDetail from "./pages/CodonDetail";
import Carrierlock from "./pages/Carrierlock";
import Reading from "./pages/Reading";
import Readings from "./pages/Readings";

import TetradicSignatureSacredExperience from "./pages/TetradicSignatureSacredExperience";
import TetradicFounderEditionOrder from "./pages/TetradicFounderEditionOrder";
import SignatureIntake from "./pages/SignatureIntake";
import Auth from "./pages/Auth";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import Admin from "./pages/Admin";
import OrbPreview from "./pages/OrbPreview";
import ResonanceBodyLab from "./pages/ResonanceBodyLab";
import OracleDetail from "./pages/OracleDetail";
import NatalProfile from "./pages/NatalProfile";
import SignalCheck from "./pages/SignalCheck";
import SignalGrounding from "./pages/SignalGrounding";
import ArgTransmission, { SxTransmission } from "./pages/ArgTransmission";
import SignalLog from "./pages/SignalLog";
import Curtain from "./pages/Curtain";

function ConduitRoute() {
  return (
    <OrielRouteGuard>
      <Conduit />
    </OrielRouteGuard>
  );
}

function SignatureRedirect() {
  const [, setLoc] = useLocation();
  useEffect(() => {
    const query = window.location.search;
    const hash = window.location.hash;
    setLoc(`/profile${query}${hash || "#static-signature"}`);
  }, [setLoc]);
  return null;
}

function AdminTabRedirect({ tab }: { tab: string }) {
  const [, setLoc] = useLocation();
  useEffect(() => setLoc(`/admin?tab=${tab}`, { replace: true }), [setLoc, tab]);
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/founders-reading" component={FoundersReading} />
      <Route path="/transmission-2027" component={Transmission2027} />
      <Route path="/gift/:token" component={GiftRedeem} />
      <Route path="/t/:token" component={TransmissionPlayer} />
      <Route path={"/orb-preview"} component={OrbPreview} />
      <Route path={"/resonance-body"} component={ResonanceBodyLab} />
      {/* The admin areas live as tabs in /admin; the old addresses open them. */}
      <Route path={"/admin/signature-letters"} component={() => <AdminTabRedirect tab="letters" />} />
      <Route path={"/admin/transmissions"} component={() => <AdminTabRedirect tab="personal" />} />
      <Route path={"/admin/lore"} component={() => <AdminTabRedirect tab="lore" />} />
      <Route path={"/admin"} component={Admin} />
      <Route path={"/auth"} component={Auth} />
      <Route path={"/complete-profile"} component={NatalProfile} />
      <Route path={"/signal/check"} component={SignalCheck} />
      <Route path={"/signal/grounding"} component={SignalGrounding} />
      <Route path={"/signal/log"} component={SignalLog} />
      <Route path={"/tx/:slug"} component={ArgTransmission} />
      <Route path={"/sx/:id"} component={SxTransmission} />
      <Route path={"/curtain"} component={Curtain} />
      <Route
        path={"/current-resonance"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile?tab=resonance#static-signature"), []);
          return null;
        }}
      />
      <Route path={"/privacy"} component={PrivacyPolicy} />
      <Route path={"/terms"} component={TermsOfService} />
      <Route
        path={"/founding-signature-letter"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/tetradic-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/oriel-signature-glimpse"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/tetradic-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/oriel-founding-signature-letter"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/tetradic-signature"), []);
          return null;
        }}
      />
      <Route path={"/signature-intake/:orderId"} component={SignatureIntake} />
      <Route path={"/"} component={Home} />
      <Route
        path={"/static-signature"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile#static-signature"), []);
          return null;
        }}
      />
      <Route path={"/founder-letter"} component={FounderLetter} />
      <Route
        path={"/final-oriel-transmission"}
        component={FinalOrielTransmission}
      />
      <Route path={"/archive"} component={Archive} />
      <Route path={"/knowledge"} component={Knowledge} />
      <Route path={"/arcana"} component={Arcana} />
      <Route path={"/core-concepts"} component={CoreConcepts} />
      <Route path={"/models-maps"} component={ModelsMaps} />
      <Route path={"/vossari-architecture"} component={VossariArchitecture} />
      {/* Redirect old /archive-index to /arcana */}
      <Route
        path={"/archive-index"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/arcana"), []);
          return null;
        }}
      />
      <Route path={"/transmission/:id"} component={TransmissionDetail} />
      <Route path={"/oracle/:oracleId"} component={OracleDetail} />
      <Route path={"/artifacts"} component={Artifacts} />
      <Route path={"/protocol"} component={Protocol} />
      <Route path={"/tiers"} component={Tiers} />
      <Route path={"/conduit"} component={ConduitRoute} />
      <Route path={"/bio-architecture"} component={BioArchitecture} />
      <Route path={"/codex"} component={Codex} />
      <Route path={"/codex/:id"} component={CodonDetail} />
      <Route path={"/cosmichronica"} component={Cosmichronica} />
      <Route
        path={"/signature-order/:orderId"}
        component={TetradicFounderEditionOrder}
      />
      <Route
        path={"/tetradic-signature"}
        component={TetradicSignatureSacredExperience}
      />
      <Route
        path={"/founder-signature-blueprint"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/tetradic-signature"), []);
          return null;
        }}
      />
      {/* THE SIGNATURE: canonical single reading page consolidating previous fragmented reading routes */}
      <Route path={"/signature"} component={SignatureRedirect} />
      {/* Redirects for old reading routes to the single /signature */}
      <Route
        path={"/blueprint"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile#static-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/carrierlock"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile#static-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/resonance"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile?tab=resonance#static-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/readings"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile#static-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/reading/static/:readingId"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile#static-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/reading/dynamic/:id"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile?tab=resonance#static-signature"), []);
          return null;
        }}
      />
      <Route
        path={"/reading/:id"}
        component={() => {
          const [, setLoc] = useLocation();
          useEffect(() => setLoc("/profile#static-signature"), []);
          return null;
        }}
      />
      <Route path={"/profile"} component={Profile} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const [location] = useLocation();
  const previousLocationRef = useRef(location);

  // Preserve browser restoration only for the long Tetradic scroll route.
  // Every other route keeps the existing load-at-top behavior.
  useEffect(() => {
    if (previousLocationRef.current === location) {
      if (location !== "/tetradic-signature") window.scrollTo(0, 0);
      return;
    }
    previousLocationRef.current = location;
    window.scrollTo(0, 0);
  }, [location]);

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <Router />
          <IntroFilm />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
