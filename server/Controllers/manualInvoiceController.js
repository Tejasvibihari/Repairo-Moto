import ManualInvoice from '../Models/manualInvoiceModel.js';
import Lead from '../Models/leadModel.js';
import Employee from '../Models/employeeModel.js';
import { clientOf } from '../Utils/channel.js';
import { actorFromReq } from '../services/notificationService.js';
import { checkUsage, invoiceSource, linkLines, saveWithStock, setUsage } from '../services/stockService.js';

// A draft or cancelled bill does not use parts.
const stockLines = (invoice) => (['paid', 'unpaid'].includes(invoice.status) ? invoice.partsUsed : []);

// A lead that has an invoice generated for it is a finished job, so its status becomes
// 'completed'. 'direct_booking' leads keep that status (it says how the job came in).
const FINAL_LEAD_STATUSES = ['completed', 'direct_booking'];
const markLeadCompleted = (lead) => {
    if (!FINAL_LEAD_STATUSES.includes(lead.status)) lead.status = 'completed';
};
// When an invoice is taken off a lead, the lead goes back to 'interested' (invoices linked
// before this change left the lead as 'booked', so both are released).
const releaseLeadStatus = (lead) => {
    if (lead.status === 'completed' || lead.status === 'booked') lead.status = 'interested';
};

const MAX_MECHANICS = 10;
/**
 * The mechanics of a bill as { mechanics, mechanic }. New clients send `mechanics`; older app versions
 * send one `mechanic`, which must not wipe the others when such an app only edits something else.
 */
const readMechanics = (body, current = []) => {
    const clean = (m) => ({ id: m?.id || null, name: String(m?.name || '').trim(), phone: String(m?.phone || '').trim() });
    const join = (list) => list.map((m) => m.name).join(', ');
    let list;
    if (Array.isArray(body.mechanics)) list = body.mechanics.map(clean);
    else if (body.mechanic !== undefined) {
        const one = clean(body.mechanic);
        list = current.length > 1 && one.name === join(current) ? current.map(clean) : [one];
    } else return {};
    list = list.filter((m, i) => m.name && (!m.id || list.findIndex((x) => String(x.id) === String(m.id)) === i)).slice(0, MAX_MECHANICS);
    return {
        mechanics: list,
        mechanic: list.length ? { id: list[0].id, name: join(list), phone: list[0].phone } : { id: null, name: '', phone: '' },
    };
};
const UNLINKED = { linked: false, invoiceId: null, linkedAt: null };
// GET /mechanics - the mechanics (employees with position "mechanic") that can be chosen
// on an invoice. Only id, name and phone are returned.
export const listMechanics = async (req, res) => {
    try {
        const employees = await Employee.find({ position: 'mechanic' })
            .select('firstName lastName phone')
            .sort({ firstName: 1, lastName: 1 })
            .lean();
        const mechanics = employees.map((e) => ({
            _id: e._id,
            name: `${e.firstName || ''} ${e.lastName || ''}`.replace(/\s+/g, ' ').trim() || 'Unnamed mechanic',
            phone: e.phone || '',
        }));
        return res.status(200).json({ success: true, count: mechanics.length, mechanics });
    } catch (error) {
        console.error('listMechanics error:', error);
        return res.status(500).json({ success: false, message: 'Server error' });
    }
};

// Helper: build filter object from query string
const buildFilter = (query) => {
    const filter = {};

    // Exact matches
    if (query.status) filter.status = query.status;
    if (query.invoiceNumber) filter.invoiceNumber = query.invoiceNumber;

    // Customer name - accepts both customerName and customerDetails.name
    if (query.customerName) {
        filter['customerDetails.name'] = { $regex: query.customerName, $options: 'i' };
    }
    if (query['customerDetails.name']) {
        filter['customerDetails.name'] = query['customerDetails.name'];
    }

    // Customer email
    if (query.customerEmail) {
        filter['customerDetails.email'] = { $regex: query.customerEmail, $options: 'i' };
    }
    if (query['customerDetails.email']) {
        filter['customerDetails.email'] = query['customerDetails.email'];
    }

    // Customer contact
    if (query.customerContact) {
        filter['customerDetails.contactNo'] = { $regex: query.customerContact, $options: 'i' };
    }
    if (query['customerDetails.contactNo']) {
        filter['customerDetails.contactNo'] = query['customerDetails.contactNo'];
    }

    // Vehicle brand - accepts both vehicleBrand and vehicleDetails.brand
    if (query.vehicleBrand) {
        filter['vehicleDetails.brand'] = { $regex: query.vehicleBrand, $options: 'i' };
    }
    if (query['vehicleDetails.brand']) {
        filter['vehicleDetails.brand'] = query['vehicleDetails.brand'];
    }

    // Vehicle model - accepts both vehicleModel and vehicleDetails.model
    if (query.vehicleModel) {
        filter['vehicleDetails.model'] = { $regex: query.vehicleModel, $options: 'i' };
    }
    if (query['vehicleDetails.model']) {
        filter['vehicleDetails.model'] = query['vehicleDetails.model'];
    }

    // Date range (invoiceDate)
    if (query.startDate || query.endDate) {
        filter.invoiceDate = {};
        if (query.startDate) {
            filter.invoiceDate.$gte = new Date(query.startDate);
        }
        if (query.endDate) {
            const endDate = new Date(query.endDate);
            endDate.setHours(23, 59, 59, 999);
            filter.invoiceDate.$lte = endDate;
        }
    }

    // Partial text search on customer name / invoice number
    if (query.search) {
        filter.$or = [
            { invoiceNumber: { $regex: query.search, $options: 'i' } },
            { 'customerDetails.name': { $regex: query.search, $options: 'i' } },
            { 'customerDetails.email': { $regex: query.search, $options: 'i' } },
            { 'customerDetails.contactNo': { $regex: query.search, $options: 'i' } },
        ];
    }

    console.log('Built filter:', JSON.stringify(filter));
    return filter;
};

// Helper: build sort object
const buildSort = (sortBy) => {
    if (!sortBy) return { invoiceDate: -1 }; // default: newest first

    // Handle format: "-field" for descending or "field" for ascending
    let field = sortBy;
    let sortOrder = 1; // ascending by default

    if (sortBy.startsWith('-')) {
        // Remove the '-' prefix and set to descending
        field = sortBy.substring(1);
        sortOrder = -1;
    }

    console.log(`BuildSort: "${sortBy}" → { ${field}: ${sortOrder} }`);
    return { [field]: sortOrder };
};

// ─────────────────────────────────────────────────────────────────
// CREATE invoice
export const createManualInvoice = async (req, res) => {
    try {
        const invoiceData = req.body;
        const { leadId } = invoiceData;
        console.log('CreateManualInvoice: Received invoice data:', JSON.stringify(invoiceData));
        // 1. Required field validations
        if (!invoiceData.invoiceNumber || typeof invoiceData.invoiceNumber !== 'string') {
            return res.status(400).json({ message: 'Valid invoiceNumber is required' });
        }
        if (!invoiceData.customerDetails?.name || !invoiceData.customerDetails?.contactNo) {
            return res.status(400).json({ message: 'Customer name and contact number are required' });
        }
        const hasParts = invoiceData.partsUsed?.length > 0;
        const hasServices = invoiceData.serviceProvided?.length > 0;
        if (!hasParts && !hasServices) {
            return res.status(400).json({ message: 'At least one part or service must be provided' });
        }
        if (invoiceData.total?.subTotal <= 0) {
            return res.status(400).json({ message: 'Subtotal must be greater than zero' });
        }

        // ─────────────────────────────────────────────
        // 2. Validate Lead if leadId was provided
        // ─────────────────────────────────────────────

        let lead = null;

        if (leadId) {
            lead = await Lead.findOne({
                _id: leadId,
                isDeleted: false,
            });

            if (!lead) {
                return res.status(404).json({
                    message:
                        'Lead not found or lead has been deleted',
                });
            }

            // Prevent linking another invoice to the same lead
            if (
                lead.invoice?.linked &&
                lead.invoice?.invoiceId
            ) {
                return res.status(409).json({
                    message:
                        'This lead is already linked with an invoice',
                    invoiceId:
                        lead.invoice.invoiceId,
                });
            }

            // Store leadId in invoice
            invoiceData.leadId = lead._id;
        } else {
            // Make sure normal invoices explicitly have null
            invoiceData.leadId = null;
        }

        // 3. Payment validation based on status
        const validMethods = ['razorpay', 'upi', 'card', 'bank_transfer', 'referral', 'cash'];
        const status = invoiceData.status || 'paid';

        if (status === 'paid') {
            // For PAID invoices: payment method is required
            if (!invoiceData.paymentDetails?.method) {
                return res.status(400).json({ message: 'Payment method is required for paid invoices' });
            }
            if (!validMethods.includes(invoiceData.paymentDetails.method)) {
                return res.status(400).json({ message: 'Invalid payment method. Valid methods are: ' + validMethods.join(', ') });
            }
            // Amount paid should be provided for paid invoices
            if (!invoiceData.paymentDetails?.amountPaid || invoiceData.paymentDetails.amountPaid <= 0) {
                return res.status(400).json({ message: 'Amount paid must be greater than zero for paid invoices' });
            }
        } else if (status === 'unpaid') {
            // For UNPAID invoices: payment details should be minimal or empty
            // This is optional and can be updated later
            if (!invoiceData.paymentDetails) {
                invoiceData.paymentDetails = {
                    method: 'cash',
                    amountPaid: 0,
                    walletAmountUsed: 0,
                    totalSettled: 0,
                    paymentDate: null,
                };
            }
        }

        // 4. GST rate range validation
        if (invoiceData.total?.sgstRate !== undefined && (invoiceData.total.sgstRate < 0 || invoiceData.total.sgstRate > 100)) {
            return res.status(400).json({ message: 'SGST rate must be between 0 and 100' });
        }
        if (invoiceData.total?.cgstRate !== undefined && (invoiceData.total.cgstRate < 0 || invoiceData.total.cgstRate > 100)) {
            return res.status(400).json({ message: 'CGST rate must be between 0 and 100' });
        }

        // 4. Create invoice
        if (Array.isArray(invoiceData.partsUsed)) invoiceData.partsUsed = await linkLines(invoiceData.partsUsed, invoiceData.partsUsed);
        const invoice = new ManualInvoice({
            ...invoiceData,
            ...readMechanics(invoiceData),
            channel: `staff_${clientOf(req)}`,
            createdBy: { id: req.user._id, name: req.user.leadBy },
        });
        await saveWithStock(invoiceSource(invoice), stockLines(invoice), actorFromReq(req), () => invoice.save());

        // 5. If invoice is linked to a lead, update lead record to reflect booking
        if (lead) {
            try {
                lead.invoice = {
                    linked: true,
                    invoiceId: invoice._id,
                    linkedAt: new Date(),
                };
                markLeadCompleted(lead);

                await lead.save();
            } catch (err) {
                console.error('Warning: invoice created but failed to update lead:', err);
            }
        }

        res.status(201).json({ success: true, data: invoice });
    } catch (error) {
        if (error.isStockError) return res.status(error.status).json({ message: error.message });
        if (error.code === 11000) {
            return res.status(409).json({ message: 'Invoice number already exists' });
        }
        console.error('Invoice creation error:', error);
        res.status(500).json({ message: error.message });
    }
};

export const updateManualInvoice = async (req, res) => {
    try {
        const { id } = req.params;
        const updates = { ...req.body };
        delete updates.channel;
        delete updates.createdBy;

        // ─────────────────────────────────────────────
        // 1. Find existing invoice
        // ─────────────────────────────────────────────

        const invoice = await ManualInvoice.findById(id);

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: 'Invoice not found',
            });
        }

        Object.assign(updates, readMechanics(req.body, invoice.mechanics));
        if (Array.isArray(updates.partsUsed)) {
            updates.partsUsed = await linkLines(updates.partsUsed, updates.partsUsed, invoice.partsUsed);
        }

        // ─────────────────────────────────────────────
        // 2. Prevent duplicate invoice number
        // ─────────────────────────────────────────────

        if (updates.invoiceNumber) {
            const existing = await ManualInvoice.findOne({
                invoiceNumber: updates.invoiceNumber,
                _id: { $ne: id },
            });

            if (existing) {
                return res.status(409).json({
                    success: false,
                    message: 'Invoice number already in use',
                });
            }
        }

        // ─────────────────────────────────────────────
        // 3. Validate payment details
        // ─────────────────────────────────────────────

        if (updates.status || updates.paymentDetails) {
            const validMethods = [
                'razorpay',
                'upi',
                'card',
                'bank_transfer',
                'referral',
                'cash',
            ];

            const status =
                updates.status || invoice.status || 'paid';

            if (status === 'paid') {
                const paymentDetails =
                    updates.paymentDetails ||
                    invoice.paymentDetails ||
                    {};

                if (!paymentDetails.method) {
                    return res.status(400).json({
                        success: false,
                        message:
                            'Payment method is required for paid invoices',
                    });
                }

                if (
                    !validMethods.includes(
                        paymentDetails.method
                    )
                ) {
                    return res.status(400).json({
                        success: false,
                        message:
                            'Invalid payment method. Valid methods are: ' +
                            validMethods.join(', '),
                    });
                }

                if (
                    !paymentDetails.amountPaid ||
                    paymentDetails.amountPaid <= 0
                ) {
                    return res.status(400).json({
                        success: false,
                        message:
                            'Amount paid must be greater than zero for paid invoices',
                    });
                }
            }
        }

        // The website and the app send "paid today" on every save. Correcting an invoice that was
        // already paid must not move its money to another day in the reports.
        const paidOn = invoice.status === 'paid' && invoice.paymentDetails?.paymentDate;
        if (paidOn && updates.paymentDetails && (updates.status || 'paid') === 'paid') {
            updates.paymentDetails = { ...updates.paymentDetails, paymentDate: paidOn };
        }

        // Before any lead is changed: is there enough stock for the new parts list?
        await checkUsage(invoiceSource(invoice), stockLines({
            status: updates.status || invoice.status, partsUsed: updates.partsUsed || invoice.partsUsed,
        }));

        // ─────────────────────────────────────────────
        // 4. Lead association handling
        // ─────────────────────────────────────────────

        const leadIdWasProvided =
            Object.prototype.hasOwnProperty.call(
                updates,
                'leadId'
            );

        const oldLeadId = invoice.leadId
            ? invoice.leadId.toString()
            : null;

        let newLeadId = null;

        if (leadIdWasProvided) {
            /*
             * Three possibilities:
             *
             * leadId not provided
             *     → do nothing
             *
             * leadId: null
             *     → remove association
             *
             * leadId: "xxxxx"
             *     → associate with new lead
             */

            if (
                updates.leadId !== null &&
                updates.leadId !== ''
            ) {
                newLeadId =
                    updates.leadId.toString();
            }

            // ─────────────────────────────────────────
            // Case 1:
            // Remove lead association
            // ─────────────────────────────────────────

            if (!newLeadId) {
                // Legacy invoices may not store leadId, so also look the
                // lead up through its own invoice reference.
                const oldLead = oldLeadId
                    ? await Lead.findById(oldLeadId)
                    : await Lead.findOne({ 'invoice.invoiceId': invoice._id });

                if (oldLead) {
                    oldLead.invoice = { ...UNLINKED };

                    // No longer associated → don't keep it as completed
                    releaseLeadStatus(oldLead);

                    await oldLead.save();
                }

                updates.leadId = null;
            }

            // ─────────────────────────────────────────
            // Case 2:
            // Associate with another lead
            // ─────────────────────────────────────────

            else {
                const newLead =
                    await Lead.findOne({
                        _id: newLeadId,
                        isDeleted: false,
                    });

                if (!newLead) {
                    return res.status(404).json({
                        success: false,
                        message:
                            'New lead not found or lead has been deleted',
                    });
                }

                // The lead may already point at a different invoice
                if (
                    newLead.invoice?.linked &&
                    newLead.invoice?.invoiceId &&
                    String(newLead.invoice.invoiceId) !== String(invoice._id)
                ) {
                    return res.status(409).json({
                        success: false,
                        message:
                            'This lead is already linked with another invoice',
                        invoiceId: newLead.invoice.invoiceId,
                    });
                }

                // Don't allow two invoices to point to the same lead.
                const existingInvoice =
                    await ManualInvoice.findOne({
                        leadId: newLead._id,
                        _id: { $ne: invoice._id },
                    }).select('_id invoiceNumber');

                if (existingInvoice) {
                    return res.status(409).json({
                        success: false,
                        message:
                            'This lead is already associated with another invoice',
                        invoiceId:
                            existingInvoice._id,
                        invoiceNumber:
                            existingInvoice.invoiceNumber,
                    });
                }

                // Release whichever lead pointed at this invoice before
                // (by leadId, or by the lead's own reference for legacy data)
                const previousLeads = await Lead.find({
                    _id: { $ne: newLead._id },
                    $or: [
                        ...(oldLeadId ? [{ _id: oldLeadId }] : []),
                        { 'invoice.invoiceId': invoice._id },
                    ],
                });

                for (const previous of previousLeads) {
                    previous.invoice = { ...UNLINKED };
                    releaseLeadStatus(previous);
                    await previous.save();
                }

                // Associate new lead
                newLead.invoice = {
                    linked: true,
                    invoiceId: invoice._id,
                    linkedAt: newLead.invoice?.linkedAt || new Date(),
                };
                markLeadCompleted(newLead);
                await newLead.save();

                updates.leadId = newLead._id;
            }
        }

        // ─────────────────────────────────────────────
        // 5. Apply invoice updates
        // ─────────────────────────────────────────────

        Object.keys(updates).forEach((key) => {
            invoice[key] = updates[key];
        });

        await saveWithStock(invoiceSource(invoice), stockLines(invoice), actorFromReq(req), () => invoice.save());

        // 6. If invoice is associated with a lead, ensure lead reflects invoice status
        try {
            const linkedLeadId = invoice.leadId;
            if (linkedLeadId) {
                const linkedLead = await Lead.findById(linkedLeadId);
                if (linkedLead) {
                    const alreadyLinked = linkedLead.invoice?.linked
                        && String(linkedLead.invoice?.invoiceId) === String(invoice._id);
                    linkedLead.invoice = linkedLead.invoice || {};
                    linkedLead.invoice.linked = true;
                    linkedLead.invoice.invoiceId = invoice._id;
                    linkedLead.invoice.linkedAt = linkedLead.invoice.linkedAt || new Date();

                    // Only set the status when the link is new, or to upgrade a lead an older
                    // version left as 'booked' - a later manual status change is not overwritten.
                    if (!alreadyLinked || linkedLead.status === 'booked') markLeadCompleted(linkedLead);

                    await linkedLead.save();
                }
            }
        } catch (err) {
            console.error('Warning: failed to sync lead after invoice update', err);
        }

        // ─────────────────────────────────────────────
        // 7. Response
        // ─────────────────────────────────────────────

        return res.status(200).json({
            success: true,
            message: leadIdWasProvided
                ? newLeadId
                    ? 'Invoice and lead association updated successfully'
                    : 'Invoice lead association removed successfully'
                : 'Invoice updated successfully',

            data: invoice,
        });

    } catch (error) {
        if (error.isStockError) return res.status(error.status).json({ success: false, message: error.message });
        console.error(
            'Update Manual Invoice Error:',
            error
        );

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message:
                    'Invoice number already exists',
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};
// ─────────────────────────────────────────────────────────────────
// DELETE invoice by ID
export const deleteManualInvoice = async (req, res) => {
    try {
        const { id } = req.params;

        // 1. Find invoice first
        const invoice = await ManualInvoice.findById(id);

        if (!invoice) {
            return res.status(404).json({
                success: false,
                message: 'Invoice not found',
            });
        }

        // 2. Remove invoice association from every lead pointing at it; a lead that was
        //    completed only because of this invoice goes back to 'interested'.
        const linkedLeads = await Lead.find({
            $or: [
                ...(invoice.leadId ? [{ _id: invoice.leadId }] : []),
                { 'invoice.invoiceId': invoice._id },
            ],
        });
        for (const linkedLead of linkedLeads) {
            linkedLead.invoice = { ...UNLINKED };
            releaseLeadStatus(linkedLead);
            await linkedLead.save();
        }

        // 3. Delete invoice; its parts go back to the inventory
        await setUsage(invoiceSource(invoice), [], actorFromReq(req), 'Invoice deleted');
        await ManualInvoice.findByIdAndDelete(id);

        return res.status(200).json({
            success: true,
            message: 'Invoice deleted successfully',
        });

    } catch (error) {
        console.error(
            'Delete Manual Invoice Error:',
            error
        );

        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
};

// ─────────────────────────────────────────────────────────────────
// GET invoice by ID
export const getManualInvoiceById = async (req, res) => {
    try {
        const { id } = req.params;
        const invoice = await ManualInvoice.findById(id).populate('leadId', 'customer status');
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }
        res.status(200).json({ success: true, data: invoice });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ─────────────────────────────────────────────────────────────────
// GET all invoices with filtering, sorting & pagination
export const getAllManualInvoices = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 20,
            sortBy,
            // filter params
            status,
            startDate,
            endDate,
            search,
            invoiceNumber,
            customerName,
            customerEmail,
            customerContact,
            vehicleBrand,
            vehicleModel,
        } = req.query;

        // Build filter object
        const filter = buildFilter({
            status,
            startDate,
            endDate,
            search,
            invoiceNumber,
            'customerDetails.name': customerName,
            'customerDetails.email': customerEmail,
            'customerDetails.contactNo': customerContact,
            'vehicleDetails.brand': vehicleBrand,
            'vehicleDetails.model': vehicleModel,
        });

        const sort = buildSort(sortBy);
        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [invoices, total] = await Promise.all([
            ManualInvoice.find(filter)
                .sort(sort)
                .skip(skip)
                .limit(parseInt(limit)),
            ManualInvoice.countDocuments(filter),
        ]);

        res.status(200).json({
            success: true,
            data: invoices,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};