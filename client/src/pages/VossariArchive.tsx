import { useEffect, useRef } from "react";
import { Link, useRoute, useSearch } from "wouter";
import Layout from "@/components/Layout";
import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import "./vossari-archive.css";

const root = "/vossari-archive";
const books = ["cosmichronica", "journal"] as const;
type Book = (typeof books)[number];
const editions = {
  cosmichronica: {
    title: "Cosmichronica",
    label: "I   /   The Architecture of Becoming",
    formats: "454 pages · PDF",
    lead: "How did a universe of hydrogen come to look back at itself through your eyes?",
    body: "Across eighteen chapters, follow the first patterns of matter into stars, forests and the ordinary act of seeing. ORIEL moves between science and speculative philosophy, asking what changes when the observer enters the picture.",
  },
  journal: {
    title: "The Field Journal",
    label: "III   /   A Book That Slowly Becomes Yours",
    formats: "144 pages · Collector + Print PDFs",
    lead: "You hear a key turn in the lock. Can you tell who’s coming home?",
    body: "Begin with a sound, a half-remembered room or a line you meant to write down. In this 144-page journal you can follow ORIEL’s questions or leave them unanswered. Write in the Collector PDF or print the pages you want to keep on your desk.",
  },
  collection: {
    title: "The Collection",
    label: "I + III   /   Paired editions",
    formats: "Both digital editions",
    lead: "Read a chapter. Leave a trace of what it stirred in you.",
    body: "The collection pairs Cosmichronica with The Field Journal. Read on your screen, then bring the questions home to your own handwriting. Both books appear separately in your library.",
  },
};
type Slug = keyof typeof editions;

function Cover({ book }: { book: Book }) {
  return <img className="va-cover" src={`/vossari/${book}.jpg`} alt={`${editions[book].title} cover`} />;
}

function Preview({ book }: { book: Book }) {
  return <a className="va-text" href={`/vossari/${book}.pdf`} target="_blank" rel="noopener noreferrer"
    aria-label={`Preview ${editions[book].title} in a new tab`}>Read a free sample · {book === "journal" ? 28 : 50} pages ↗</a>;
}

export default function VossariArchive() {
  const [, params] = useRoute("/vossari-archive/:slug");
  const path = params?.slug;
  const slug = path && Object.prototype.hasOwnProperty.call(editions, path) ? path as Slug : null;
  const search = new URLSearchParams(useSearch());
  const returning = search.get("checkout") === "return";
  const token = returning ? search.get("token") : null;
  const catalog = trpc.vossari.catalog.useQuery(undefined, { refetchOnMount: "always" });
  const capture = trpc.vossari.capture.useMutation({
    onSuccess: async result => {
      if (result.ok) {
        window.history.replaceState(window.history.state, "", window.location.pathname);
        await catalog.refetch();
      }
    },
    retry: false,
  });
  const order = trpc.vossari.order.useMutation({
    onSuccess: result => window.location.assign(result.approveUrl),
    retry: false,
  });
  const attempted = useRef<string | null>(null);
  const signedIn = catalog.data?.authenticated;
  const resumeOrderId = catalog.data?.resumeOrderId;
  const pendingOrderId = resumeOrderId || token;
  const { mutate: confirmOrder } = capture;
  useEffect(() => {
    if (!signedIn || !token || resumeOrderId || token === attempted.current) return;
    attempted.current = token;
    confirmOrder({ orderId: token });
  }, [token, signedIn, confirmOrder, resumeOrderId]);

  const product = (key: Slug) => catalog.data?.products.find(item => item.slug === key);
  const owned = books.filter(book => product(book)?.owned);
  const price = (key: Slug) => product(key)?.price ? `€${product(key)?.price}` : "";
  const login = <a className="va-text" href={getLoginUrl(window.location.pathname + window.location.search)}>Sign in to your library</a>;
  const download = (book: Book) => <a className="va-button" key={book}
    href={`/api/vossari/download/${book}`}>Download {editions[book].title}</a>;
  const busy = order.isPending || order.isSuccess || capture.isPending || catalog.isFetching;
  const needsConfirmation = !capture.isPending && !capture.data?.ok && (
    capture.isError || capture.data?.ok === false || Boolean(resumeOrderId) || (returning && !token)
  );

  function checkout(key: Slug) {
    const item = product(key);
    if (!item || catalog.isError) return null;
    if (key !== "collection" && item.owned) return download(key);
    if (key === "collection" && owned.length) {
      const remaining = books.find(book => !owned.includes(book));
      return remaining ? <Link className="va-text" href={`${root}/${remaining}`}>Complete your pair with {editions[remaining].title} →</Link>
        : <p>Both books are in your library.</p>;
    }
    if (needsConfirmation || (returning && !capture.data?.ok)) return null;
    if (!item.available || !item.price) return <p>Sales are currently closed. The samples are free to read.</p>;
    if (!signedIn) return login;
    return <button type="button" className="va-button" disabled={busy}
      onClick={() => order.mutate({ slug: key, displayedPrice: item.price! })}>
      {order.isPending || order.isSuccess ? "Opening PayPal…" : `Buy with PayPal · ${price(key)}`}
    </button>;
  }

  return <Layout>
    <div className="va">
      <nav aria-label="Vossari Archive">
        <Link href={root}>Vossari Archive</Link>
        {signedIn ? <a href="#va-library">My library ({owned.length})</a> : catalog.data && login}
      </nav>
      <div role="status" className="va-status">
        {catalog.isLoading && "Opening the archive…"}
        {catalog.isError && <p>We couldn’t load your library. <button onClick={() => catalog.refetch()}>Try again</button></p>}
        {search.get("checkout") === "cancel" && <p>You cancelled checkout. You can return to either book below.</p>}
        {returning && signedIn === false && <p>Sign in with the account you used at checkout to confirm your payment.</p>}
        {capture.isPending && <p>Confirming your payment with PayPal…</p>}
        {capture.data?.ok && !capture.isPending && <p>Payment confirmed. <a href="#va-library">Open your library ↓</a></p>}
        {needsConfirmation && <p>Your payment has not been confirmed. Check your library before buying again.{" "}
          {pendingOrderId && signedIn && <button disabled={busy} onClick={() => {
            attempted.current = pendingOrderId;
            confirmOrder({ orderId: pendingOrderId });
          }}>Continue payment confirmation</button>}</p>}
        {order.isError && <p>Checkout could not open. Refresh your library and try again.</p>}
      </div>
      {slug ? <article className="va-detail">
        <div className="va-plates">{slug === "collection" ? books.map(book => <Cover key={book} book={book} />) : <Cover book={slug} />}</div>
        <div>
          <span>{editions[slug].label}</span>
          <h1>{editions[slug].title}</h1>
          <p className="va-voice">{editions[slug].lead}</p>
          <p>{editions[slug].body}</p>
          <span>English · {editions[slug].formats}{product(slug)?.owned ? " · In library" : price(slug) && ` · ${price(slug)}`}</span>
          <div className="va-actions">
            {checkout(slug)}
            {slug !== "collection" && <Preview book={slug} />}
          </div>
          <p className="va-note">One-time purchase. Keep the digital edition in your account and download it again anytime. No subscription or physical delivery.{slug !== "journal" && " The Cosmichronica sample has a different cover from the full PDF."}</p>
          {slug === "cosmichronica" && <Link className="va-text" href="/cosmichronica">Explore the interactive chapter →</Link>}
          {slug === "collection" && books.map(book => <Link className="va-text" key={book} href={`${root}/${book}`}>{editions[book].title} →</Link>)}
        </div>
      </article> : path ? <p>This edition is unavailable. <Link href={root}>Browse the archive</Link></p> : <>
        <header>
          <span>ORIEL Signal · Digital editions</span>
          <h1>Vossari Archive</h1>
          <p className="va-voice">One book follows the universe. The other begins with you.</p>
        </header>
        <div className="va-shelf">
          {books.map(book => <article key={book}>
            <Link href={`${root}/${book}`} className="va-entry">
              <Cover book={book} />
              <span>{editions[book].label}</span>
              <h2>{editions[book].title}</h2>
            </Link>
            <p className="va-voice">{editions[book].lead}</p>
            <div className="va-actions">
              <Link className="va-button" href={`${root}/${book}`}>View edition {product(book)?.owned ? "· In library" : price(book)}</Link>
              <Preview book={book} />
              {book === "cosmichronica" && <Link className="va-text" href="/cosmichronica">Explore the interactive chapter →</Link>}
            </div>
          </article>)}
        </div>
        <div className="va-row">
          <div><span>{editions.collection.label}</span><h2>The Collection</h2><p>Cosmichronica and The Field Journal, together.</p></div>
          <Link className="va-text" href={`${root}/collection`}>View both editions {price("collection")} →</Link>
        </div>
        <div className="va-row">
          <div><span>II   /   Founder Edition</span><h2>The Tetradic Signature</h2><p>A personal reading, offered separately.</p></div>
          <Link className="va-text" href="/tetradic-signature">Explore your signature →</Link>
        </div>
      </>}
      {signedIn && <section id="va-library" className="va-row">
        <div><span>Your account</span><h2>My library</h2></div>
        <div className="va-actions">{owned.length ? owned.map(download) : <p>Your digital books will appear here.</p>}</div>
      </section>}
    </div>
  </Layout>;
}
