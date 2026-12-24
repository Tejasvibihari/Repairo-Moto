import { UserPen, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import Button from '@mui/material/Button';
import axiosClient from '../service/axiosClient';
import AlertSnackBar from './ui/AlertSnackBar';
import { errorMessage } from '../utils/errorMessage';

const formatDate = (value) => (value
    ? new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—');

export default function BlogTable({ blogs, onDeleted }) {
    const editPath = useLocation().pathname.startsWith('/employee/') ? '/employee/edit-blog' : '/edit-blog';
    const [toDelete, setToDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

    const deleteBlog = async () => {
        setDeleting(true);
        try {
            await axiosClient.delete(`/api/admin/blog/${toDelete._id}`);
            onDeleted(toDelete._id);
            setToDelete(null);
            setSnack({ open: true, message: 'Blog deleted.', severity: 'success' });
        } catch (error) {
            setSnack({ open: true, message: errorMessage(error, 'Could not delete the blog.'), severity: 'error' });
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="p-4 border border-gray-200 rounded shadow-sm">
            <AlertSnackBar open={snack.open} message={snack.message} severity={snack.severity} onClose={() => setSnack((s) => ({ ...s, open: false }))} />
            <div className="overflow-x-auto">
                <table className="min-w-full w-full divide-y divide-gray-200 text-sm">
                    <thead className="bg-gray-100">
                        <tr>
                            <th className="px-4 py-2 text-left">No.</th>
                            <th className="px-4 py-2 text-left">Title</th>
                            <th className="px-4 py-2 text-left">Image</th>
                            <th className="px-4 py-2 text-left">Author</th>
                            <th className="px-4 py-2 text-left">Status</th>
                            <th className="px-4 py-2 text-left">Date</th>
                            <th className="px-4 py-2 text-end">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {blogs.length === 0 && (
                            <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-500">No blogs yet</td></tr>
                        )}
                        {blogs.map((blog, index) => (
                            <tr key={blog._id} className="hover:bg-gray-50 border-b border-gray-200">
                                <td className="px-3 py-2">{index + 1}</td>
                                <td className="px-3 py-2">{blog.title}</td>
                                <td className="px-3 py-2">
                                    <img src={blog.banner ? `${import.meta.env.VITE_API_URL}${blog.banner}` : '/logo/logo72.png'} alt="" className="w-16 h-10 object-cover rounded" />
                                </td>
                                <td className="px-3 py-2">{blog.author}</td>
                                <td className="px-3 py-2">
                                    <span className={`px-2 py-1 rounded text-xs font-medium ${blog.status === 'published' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                                        {blog.status === 'published' ? 'Published' : 'Draft'}
                                    </span>
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">{formatDate(blog.createdAt)}</td>
                                <td className="px-3 py-2">
                                    <div className="flex gap-2 flex-wrap justify-end">
                                        <Link to={`${editPath}/${blog._id}`} aria-label={`Edit ${blog.title}`} className="flex items-center justify-center bg-primary text-white py-2 rounded-md px-3 cursor-pointer hover:bg-transparent hover:text-primary border border-primary">
                                            <UserPen size={18} className="mr-0 md:mr-2" />
                                            <span className="hidden md:inline">Edit</span>
                                        </Link>
                                        <button type="button" onClick={() => setToDelete(blog)} aria-label={`Delete ${blog.title}`} className="flex items-center justify-center bg-transparent text-red-600 py-2 rounded-md px-3 cursor-pointer hover:bg-red-600 hover:text-white border border-red-600">
                                            <Trash2 size={18} className="mr-0 md:mr-2" />
                                            <span className="hidden md:inline">Delete</span>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <Dialog open={!!toDelete} onClose={() => !deleting && setToDelete(null)} maxWidth="xs" fullWidth>
                <DialogTitle>Delete this blog?</DialogTitle>
                <DialogContent>“{toDelete?.title}” will be removed from the website. This cannot be undone.</DialogContent>
                <DialogActions>
                    <Button onClick={() => setToDelete(null)} disabled={deleting}>Keep it</Button>
                    <Button onClick={deleteBlog} variant="contained" color="error" disabled={deleting}>{deleting ? 'Deleting…' : 'Delete'}</Button>
                </DialogActions>
            </Dialog>
        </div>
    );
}
