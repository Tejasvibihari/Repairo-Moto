import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import BlogEditor from './BlogEditor';
import BlogLivePreview from './BlogLivePreview';
import CircularLoading from './ui/CircularLoading';
import Heading from './ui/Heading';
import axiosClient from '../service/axiosClient';
import { errorMessage } from '../utils/errorMessage';

const EMPTY = { title: '', content: '', banner: null, status: 'published' };

/** Add a blog, or edit one when the address has an id. Used by the admin and by staff. */
export default function BlogForm() {
    const { id } = useParams();
    const [blog, setBlog] = useState(EMPTY);
    const [loading, setLoading] = useState(!!id);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!id) return;
        axiosClient.get(`/api/admin/blog/manage/${id}`)
            .then(({ data }) => setBlog({ title: data.title || '', content: data.content || '', banner: data.banner || null, status: data.status }))
            .catch((err) => setError(errorMessage(err, 'Could not load the blog.')))
            .finally(() => setLoading(false));
    }, [id]);

    if (loading) return <div className="flex justify-center p-10"><CircularLoading /></div>;
    if (error) return <p className="p-6 font-semibold text-red-600">{error}</p>;

    const set = (field) => (value) => setBlog((b) => ({ ...b, [field]: value }));
    return (
        <>
            <Heading heading={id ? 'Edit Blog' : 'Add Blog'} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
                <BlogEditor
                    blogId={id}
                    title={blog.title} setTitle={set('title')}
                    content={blog.content} setContent={set('content')}
                    banner={blog.banner} setBanner={set('banner')}
                    status={blog.status} setStatus={set('status')}
                />
                <BlogLivePreview title={blog.title} content={blog.content} banner={blog.banner} />
            </div>
        </>
    );
}
