import { motion } from 'framer-motion';
import { Home, IndianRupee, MapPin, Star } from 'lucide-react';

/*
 * Real customer reviews only, added with the customer's permission. Example:
 *   { name: 'नाम', area: 'इलाका', rating: 5, text: 'ग्राहक ने जो लिखा' },
 * As soon as one is added here, reviews replace the promises below.
 */
const REVIEWS = [];

const PROMISES = [
    { icon: Home, title: 'घर बैठे बाइक सर्विस', text: 'गैराज के चक्कर लगाने की ज़रूरत नहीं। ऐप से बुक कीजिए, हमारा मैकेनिक आपके दरवाज़े पर आएगा।' },
    { icon: IndianRupee, title: 'पहले अनुमान, फिर काम', text: 'बुकिंग के समय ही ऐप में सर्विस का अनुमानित खर्च देखिए, ताकि आप सोच-समझकर फ़ैसला ले सकें।' },
    { icon: MapPin, title: 'मैकेनिक कहाँ पहुँचा, देखिए', text: 'ऐप में अपने मैकेनिक की लाइव लोकेशन और बाइक के काम की हर अपडेट पाइए।' },
];

const card = 'flex flex-col items-center rounded-2xl border-t-4 border-primary bg-white p-8 text-center shadow-lg';
const badge = 'mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-primary text-3xl font-bold text-secondary';

export default function CustomerReviews() {
    const hasReviews = REVIEWS.length > 0;

    return (
        <section className="w-full bg-gray-100 px-4 py-20" lang="hi" aria-labelledby="reviews-title">
            <div className="mx-auto max-w-7xl">
                <h2 id="reviews-title" className="mb-12 text-center text-3xl font-bold leading-snug text-primary md:text-4xl">
                    {hasReviews ? 'हमारे ग्राहक क्या कहते हैं' : 'आपसे हमारा वादा'}
                </h2>
                <motion.div
                    className="grid grid-cols-1 gap-8 md:grid-cols-3"
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6 }}
                    viewport={{ once: true, amount: 0.1 }}
                >
                    {hasReviews
                        ? REVIEWS.map(({ name, area, rating, text }) => (
                            <figure key={name + text} className={card}>
                                <div className={badge} aria-hidden="true">{[...name][0]}</div>
                                <blockquote className="mb-6 leading-relaxed text-gray-700">“{text}”</blockquote>
                                <figcaption className="mt-auto">
                                    <strong className="block text-lg text-secondary">{name}</strong>
                                    {area && <span className="text-sm text-gray-500">{area}</span>}
                                    <span className="mt-2 flex justify-center gap-1 text-primary" role="img" aria-label={`5 में से ${rating} स्टार`}>
                                        {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={18} fill={n <= rating ? 'currentColor' : 'none'} />)}
                                    </span>
                                </figcaption>
                            </figure>
                        ))
                        : PROMISES.map(({ icon: Icon, title, text }) => (
                            <div key={title} className={card}>
                                <div className={badge} aria-hidden="true"><Icon size={34} /></div>
                                <h3 className="mb-3 text-xl font-bold leading-snug text-secondary">{title}</h3>
                                <p className="leading-relaxed text-gray-700">{text}</p>
                            </div>
                        ))}
                </motion.div>
            </div>
        </section>
    );
}
