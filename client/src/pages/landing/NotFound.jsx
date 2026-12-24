import { Link } from 'react-router-dom';
import NavBar from '../../components/ui/NavBar';
import Footer from '../../components/landing/Footer';

export default function NotFound() {
    return (
        <>
            <NavBar />
            <main className="flex min-h-[60vh] flex-col items-center justify-center bg-gray-50 px-6 pb-16 pt-32 text-center">
                <p className="text-6xl font-extrabold text-primary">404</p>
                <h1 className="mt-4 text-3xl font-extrabold text-secondary">Page not found</h1>
                <p className="mt-3 max-w-md text-gray-600">This address does not exist, or the page has moved.</p>
                <Link to="/" className="mt-8 rounded-xl bg-primary px-6 py-3 font-bold text-secondary">Go to the home page</Link>
            </main>
            <Footer />
        </>
    );
}
