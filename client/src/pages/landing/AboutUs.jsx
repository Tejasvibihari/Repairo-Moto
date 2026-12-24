    import { Facebook, Instagram, Twitter, Linkedin } from 'lucide-react';
    import NavBar from '../../components/ui/NavBar';
    import BreadCrumbs from '../../components/ui/BreadCrumbs'
    import Footer from '../../components/landing/Footer';
    import CustomerReviews from '../../components/landing/CustomerReviews';
    import { motion } from 'framer-motion';

    // Animation variants for reuse
    const fadeIn = {
        hidden: { opacity: 0, y: 20 },
        visible: {
            opacity: 1,
            y: 0,
            transition: { duration: 0.6 }
        }
    };

    const fadeInLeft = {
        hidden: { opacity: 0, x: -50 },
        visible: {
            opacity: 1,
            x: 0,
            transition: { duration: 0.7 }
        }
    };

    const fadeInRight = {
        hidden: { opacity: 0, x: 50 },
        visible: {
            opacity: 1,
            x: 0,
            transition: { duration: 0.7 }
        }
    };

    const staggerChildren = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: {
                staggerChildren: 0.2
            }
        }
    };

    const imageHover = {
        rest: { scale: 1 },
        hover: {
            scale: 1.05,
            transition: { duration: 0.4, ease: "easeInOut" }
        }
    };

    export default function AboutUs() {
        return (
            <>
                <NavBar />
                <div className="min-h-screen">

                    {/* Hero Section */}
                    <div className="relative z-10 text-center bg-cover bg-center bg-no-repeat h-72 flex items-center justify-center text-white"
                        style={{ backgroundImage: "url('/images/Breadcrums.png')" }}
                    >
                        <div className="absolute inset-0 bg-gradient-to-b from-black/70 to-transparent z-0" />
                        <motion.div
                            className="relative z-10 text-center"
                            initial={{ opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8 }}
                        >
                            <motion.h2
                                className="text-4xl md:text-5xl font-bold mb-4"
                                initial={{ opacity: 0, y: -20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.3, duration: 0.6 }}
                            >
                                About Us
                            </motion.h2>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ delay: 0.5, duration: 0.6 }}
                            >
                                <BreadCrumbs
                                    items={[
                                        { label: 'Home', href: '/' },
                                        { label: 'About Us', },
                                    ]}
                                />
                            </motion.div>
                        </motion.div>
                    </div>

                    {/* Our History */}
                    <div className="text-center mb-12 px-5 py-10">
                        <motion.div
                            className="text-center mb-12"
                            initial="hidden"
                            whileInView="visible"
                            viewport={{ once: true, amount: 0.3 }}
                            variants={fadeIn}
                        >
                            <div className="max-w-7xl mx-auto">
                                <div className="text-center mb-12">
                                    <motion.h3
                                        className="text-2xl font-bold text-center text-primary mb-5"
                                        initial={{ opacity: 0, y: 10 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.4 }}
                                        viewport={{ once: true }}
                                    >
                                        OUR HISTORY
                                    </motion.h3>

                                    <div className="max-w-5xl mx-auto">
                                        <motion.p
                                            className="text-gray-600 leading-relaxed mb-4 text-justify sm:text-justify px-4 sm:px-0"
                                            variants={fadeIn}
                                        >
                                            Founded with a passion for two-wheelers, Repairo Moto began as a humble initiative to make bike servicing more accessible and customer-friendly. We noticed the gap in reliable doorstep bike repair services and took the initiative to bridge it by providing expert mechanics at your convenience.
                                        </motion.p>
                                        <motion.p
                                            className="text-gray-600 leading-relaxed text-justify sm:text-justify px-4 sm:px-0"
                                            variants={fadeIn}
                                        >
                                            Over the years, Repairo Moto has grown into a trusted name for bike repairs, maintenance, and emergency breakdown support. Our commitment to transparency, affordability, and professional care has earned us the trust of hundreds of riders. We continue to expand our services, driven by the belief that every bike deserves the best care—wherever you are.
                                        </motion.p>
                                    </div>
                                </div>
                            </div>
                        </motion.div>

                        {/* Images */}
                        <div className="container mx-auto px-5 lg:px-20">
                            <motion.div
                                className="flex flex-col items-center p-8 bg-gray-50 rounded-2xl"
                                initial={{ opacity: 0, scale: 0.95 }}
                                whileInView={{ opacity: 1, scale: 1 }}
                                transition={{ duration: 0.5 }}
                                viewport={{ once: true }}
                            >
                                <motion.div
                                    className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6"
                                    variants={staggerChildren}
                                    initial="hidden"
                                    whileInView="visible"
                                    viewport={{ once: true, amount: 0.2 }}
                                >
                                    {/* Left Image */}
                                    <motion.div
                                        className="overflow-hidden"
                                        variants={fadeIn}
                                    >
                                        <motion.div
                                            initial="rest"
                                            whileHover="hover"
                                            animate="rest"
                                        >
                                            <motion.img
                                                src="/images/pic2.jpeg"
                                                alt="Motorcycle helmets"
                                                className="object-cover rounded-lg"
                                                variants={imageHover}
                                            />
                                        </motion.div>
                                    </motion.div>

                                    {/* Middle Image */}
                                    <motion.div
                                        className="overflow-hidden md:mt-16"
                                        variants={fadeIn}
                                    >
                                        <motion.div
                                            initial="rest"
                                            whileHover="hover"
                                            animate="rest"
                                        >
                                            <motion.img
                                                src="/images/pic5.jpeg"
                                                alt="Mechanic with tools"
                                                className="object-cover rounded-lg"
                                                variants={imageHover}
                                            />
                                        </motion.div>
                                    </motion.div>

                                    {/* Right Image */}
                                    <motion.div
                                        className="overflow-hidden"
                                        variants={fadeIn}
                                    >
                                        <motion.div
                                            initial="rest"
                                            whileHover="hover"
                                            animate="rest"
                                        >
                                            <motion.img
                                                src="/images/pic6.jpeg"
                                                alt="Car tires"
                                                className="object-cover rounded-lg"
                                                variants={imageHover}
                                            />
                                        </motion.div>
                                    </motion.div>
                                </motion.div>
                            </motion.div>
                        </div>
                    </div>

                    <CustomerReviews />

                    {/* Vision and Mission Section */}
                    <div className="w-full overflow-x-clip bg-white py-16">
                        <div className="container mx-auto px-4 max-w-7xl">
                            {/* Vision Section - Text Right, Image Left */}
                            <motion.div
                                className="flex flex-col md:flex-row items-center mb-20"
                                initial="hidden"
                                whileInView="visible"
                                viewport={{ once: true, amount: 0.3 }}
                            >
                                {/* Left Side - Image */}
                                <motion.div
                                    className="w-full md:w-2/3 mb-8 md:mb-0 md:pr-8"
                                    variants={fadeInLeft}
                                >
                                    <motion.div
                                        className="rounded-lg overflow-hidden shadow-lg h-96 md:h-[28rem]"
                                        whileHover={{ scale: 1.02, transition: { duration: 0.3 } }}
                                    >
                                        <img
                                            src="/images/bikers_04.jpg"
                                            alt="Our Vision"
                                            className="w-full h-full object-cover rounded-2xl shadow-xl"
                                        />
                                    </motion.div>
                                </motion.div>

                                {/* Right Side - Text */}
                                <motion.div
                                    className="w-full md:w-1/2 md:pl-8"
                                    variants={fadeInRight}
                                >
                                    <motion.h2
                                        className="text-3xl font-bold text-primary mb-6"
                                        initial={{ opacity: 0, y: 10 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.5 }}
                                        viewport={{ once: true }}
                                    >
                                        OUR VISION
                                    </motion.h2>
                                    <motion.div
                                        className="w-16 h-1 bg-primary mb-6"
                                        initial={{ width: 0 }}
                                        whileInView={{ width: 64 }}
                                        transition={{ duration: 0.7 }}
                                        viewport={{ once: true }}
                                    ></motion.div>
                                    <motion.p
                                        className="text-gray-700 mb-4"
                                        variants={fadeIn}
                                    >
                                        At Repairo Moto, our vision is to redefine bike service by offering a seamless, transparent, and tech-driven experience for every rider. We aim to become India's most trusted name for two-wheeler care.
                                    </motion.p>
                                    <motion.p
                                        className="text-gray-700 mb-6"
                                        variants={fadeIn}
                                    >
                                        We believe your ride deserves the best care — from regular servicing to urgent repairs — and we're committed to making high-quality bike maintenance easy, accessible, and reliable.
                                    </motion.p>

                                </motion.div>
                            </motion.div>

                            {/* Mission Section - Text Left, Image Right */}
                            <motion.div
                                className="flex flex-col-reverse md:flex-row items-center"
                                initial="hidden"
                                whileInView="visible"
                                viewport={{ once: true, amount: 0.3 }}
                            >
                                {/* Left Side - Text */}
                                <motion.div
                                    className="w-full md:w-1/2 md:pr-8"
                                    variants={fadeInLeft}
                                >
                                    <motion.h2
                                        className="text-3xl font-bold text-primary mb-6"
                                        initial={{ opacity: 0, y: 10 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.5 }}
                                        viewport={{ once: true }}
                                    >
                                        OUR MISSION
                                    </motion.h2>
                                    <motion.div
                                        className="w-16 h-1 bg-primary mb-6"
                                        initial={{ width: 0 }}
                                        whileInView={{ width: 64 }}
                                        transition={{ duration: 0.7 }}
                                        viewport={{ once: true }}
                                    ></motion.div>
                                    <motion.p
                                        className="text-gray-700 mb-4"
                                        variants={fadeIn}
                                    >
                                        Repairo Moto’s mission is to deliver professional and affordable bike service at your doorstep or nearest partner garage. Our team of certified mechanics ensures that your two-wheeler stays in top condition.
                                    </motion.p>
                                    <motion.p
                                        className="text-gray-700 mb-6"
                                        variants={fadeIn}
                                    >
                                        Through innovation, digital convenience, and dedicated service, we strive to eliminate the hassle from traditional repair experiences — making two-wheeler maintenance smooth and stress-free.
                                    </motion.p>

                                </motion.div>

                                {/* Right Side - Image */}
                                <motion.div
                                    className="w-full md:w-1/2 mb-8 md:mb-0 md:pl-8"
                                    variants={fadeInRight}
                                >
                                    <motion.div
                                        className="rounded-lg overflow-hidden shadow-lg h-96 md:h-[28rem]"
                                        whileHover={{ scale: 1.02, transition: { duration: 0.3 } }}
                                    >
                                        <img
                                            src="/images/bikemaintenance.jpg"
                                            alt="Our Mission"
                                            className="w-full h-full object-cover rounded-2xl shadow-xl"
                                        />
                                    </motion.div>
                                </motion.div>
                            </motion.div>
                        </div>
                    </div>

                </div>

                {/* Footer */}
                <Footer />
            </>
        )
    }