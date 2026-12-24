import { useEffect, useState } from 'react';
import Heading from '../../components/ui/Heading';
import BlogTable from '../../components/BlogTable';
import axiosClient from '../../service/axiosClient';
import CircularLoading from '../../components/ui/CircularLoading';
import { errorMessage } from '../../utils/errorMessage';

export default function ManageBlog() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [allBlogs, setAllBlogs] = useState([]);

    useEffect(() => {
        axiosClient.get('/api/admin/blog/manage')
            .then(({ data }) => setAllBlogs(data.blogs))
            .catch((err) => setError(errorMessage(err, 'Could not load the blogs.')))
            .finally(() => setLoading(false));
    }, []);

    return (
        <>
            <Heading heading={"Manage Blog"} />
            <div className='shadow-sm border border-gray-300 rounded p-4'>
                {loading ? <CircularLoading />
                    : error ? <p className="text-red-600">{error}</p>
                        : <BlogTable blogs={allBlogs} onDeleted={(id) => setAllBlogs((list) => list.filter((b) => b._id !== id))} />}
            </div>
        </>
    );
}
