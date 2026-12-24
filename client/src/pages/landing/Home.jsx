import React from 'react'
import EngineJourney from '../../components/landing/engine/EngineJourney'
import NavBar from "../../components/ui/NavBar"
import Feature from '../../components/landing/Feature'
import Footer from '../../components/landing/Footer'
import AboutSection from '../../components/landing/AboutSection'
import WhyChooseUs from '../../components/landing/WhyChooseUs'
import HowItWorks from '../../components/landing/HowItWork'
import CTASection from '../../components/landing/CtaSection'
import ServicePlanner from '../../components/landing/engine/ServicePlanner'
import MobileAppBanner from '../../components/landing/MobileAppBanner'
import DynamicAppContent from '../../components/landing/DynamicAppContent'

export default function Home() {
    return (
        <div>
            <NavBar />
            <DynamicAppContent />
            <EngineJourney />
            <ServicePlanner />
            <AboutSection />
            <Feature />
            <MobileAppBanner />
            <WhyChooseUs />
            <HowItWorks />
            <CTASection />
            <Footer />
        </div>
    )
}