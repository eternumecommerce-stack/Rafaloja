import Media from "@/components/Media";
import TrustStars from "@/components/TrustStars";
import type { SocialProof } from "./socialProof";

export default function CustomerReviews({ rating, reviews }: Pick<SocialProof, "rating" | "reviews">) {
  if (reviews.length === 0) return null;
  return (
    <section className="animate-section page-width pb-10 md:pb-16">
      <div className="mx-auto max-w-[900px]">
        <h2 className="text-[20px] font-bold md:text-[24px]">Customer Reviews</h2>
        <p className="text-[13px] text-muted">Verified purchases.</p>

        <div className="mt-4 flex flex-col items-center rounded-lg border border-trust/25 bg-trust/[0.06] px-4 py-5 text-center">
          <p className="flex items-center gap-1 text-[14px] font-semibold">
            <svg viewBox="0 0 24 24" className="size-4 fill-trust" aria-hidden="true">
              <path d="M12 2.5l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17.4l-6.1 3.5 1.5-6.8-5.2-4.6 6.9-.7z" />
            </svg>
            Trustpilot
          </p>
          <p className="mt-2 text-[15px]">
            <span className="text-[22px] font-bold">{rating.average}</span> out of 5 ({rating.count} reviews)
          </p>
          <TrustStars size={20} className="mt-2" />
          <p className="mt-2 text-[12px] text-muted">Based on verified reviews</p>
        </div>

        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          {reviews.map((r) => (
            <li key={r.author} className="flex flex-col overflow-hidden rounded-lg border border-line bg-white shadow-sm">
              <Media
                src={r.photo}
                alt={`Review photo by ${r.author}`}
                ratio="1 / 1"
                rounded="rounded-none"
                sizes="(min-width: 750px) 300px, 50vw"
              />
              <div className="flex flex-1 flex-col p-3">
                <div className="flex items-center justify-between gap-2">
                  <TrustStars size={14} />
                  <span className="text-[11px] text-muted">{r.when}</span>
                </div>
                <p className="mt-2 text-[13px] font-bold leading-snug">{r.title}</p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-body">{r.body}</p>
                <p className="mt-auto pt-3 text-[12px] text-muted">{r.author}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
