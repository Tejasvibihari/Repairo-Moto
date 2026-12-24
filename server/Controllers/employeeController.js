import Employee from "../Models/employeeModel.js";
import { generateReferralCode } from "../Utils/generateReferralCode.js";
import bcrypt from "bcryptjs";
import fs from "fs";
import jwt from "jsonwebtoken";
import path from 'path';
import { localNumber, looksLikePhone, phoneMatchQuery } from "../Utils/phone.js";
import { accessFor, findRole } from "../services/roleService.js";
import { normalizeRoleKey } from "../Utils/permissions.js";
import { newPassword } from "../Utils/password.js";

const SAFE = "-password -otp -otpExpires";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUPLICATE_EMAIL = "An employee with this e-mail already exists";

const INVALID_PHONE = "Enter a valid 10-digit mobile number.";
const DUPLICATE_PHONE = "An employee with this phone number already exists";

/** Token + response body for a logged-in employee. Shared by password login and WhatsApp-OTP login. */
export const buildEmployeeSession = async (employee) => {
    const token = jwt.sign(
        { id: employee._id, role: employee.position },
        process.env.EMPLOYEE_JWT_SECRET,
        { expiresIn: "7d" } // Token expires in 7 day
    );
    // Exclude the password (and any stored OTP) from the response
    const { password: _p, otp: _o, otpExpires: _e, ...employeeData } = employee._doc;
    return { message: "Sign-in successful", token, employee: { ...employeeData, access: await accessFor(employee) } };
};
export const createEmployee = async (req, res) => {
    const {
        firstName,
        lastName,
        email,
        phone,
        position,
        address,
        city,
        state,
        pinCode,
        aadhar,
        dl
    } = req.body;

    try {
        // Phone is required, must be a real mobile number, and must be unique (like email)
        const localPhone = localNumber(phone);
        if (!localPhone) {
            return res.status(400).json({ message: INVALID_PHONE });
        }

        // Check if employee already exists
        if (!EMAIL.test(String(email || '').trim())) return res.status(400).json({ message: "Enter a valid e-mail address." });
        if (await Employee.exists({ email })) return res.status(400).json({ message: DUPLICATE_EMAIL });
        const phoneTaken = await Employee.findOne(phoneMatchQuery(localPhone)).select("_id").lean();
        if (phoneTaken) {
            return res.status(400).json({ message: DUPLICATE_PHONE });
        }

        const role = position ? await findRole(position) : null;
        if (!role) {
            return res.status(400).json({ message: "Choose a valid role for this employee." });
        }

        const password = newPassword();
        const hashedPassword = await bcrypt.hash(password, 10);

        const referralCode = req.referralCodeForUpload;
        // Extract file paths from multer fields
        const getRelativePath = (file) => file ? path.join('/uploads', path.relative('uploads', file.path)).replace(/\\/g, '/') : null;

        const profileImagePath = getRelativePath(req.files?.profileImage?.[0]);
        const aadharFrontPath = getRelativePath(req.files?.aadharFront?.[0]);
        const aadharBackPath = getRelativePath(req.files?.aadharBack?.[0]);
        const dlImagePath = getRelativePath(req.files?.dlImage?.[0]);

        // Create new employee
        const newEmployee = new Employee({
            firstName,
            lastName,
            email,
            phone: localPhone,
            position: role.key,
            password: hashedPassword,
            address,
            city,
            state,
            pinCode,
            referralCode,
            aadhar,
            dl,
            profileImage: profileImagePath,
            aadharImages: {
                front: aadharFrontPath,
                back: aadharBackPath
            },
            dlImage: dlImagePath
        });

        await newEmployee.save();
        const { password: _hash, ...employee } = newEmployee.toObject();

        res.status(201).json({
            message: "Employee created successfully",
            employee,
            generatedPassword: password, // shown to the admin once, to pass on to the staff member
        });

    } catch (error) {
        if (error?.code === 11000) {   // two requests raced past the checks above
            const field = Object.keys(error.keyPattern || {})[0];
            return res.status(400).json({ message: field === "phone" ? DUPLICATE_PHONE : DUPLICATE_EMAIL });
        }
        console.error("Error creating employee:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};

// Employee Sign In — "identifier" is an email OR a phone number ("email" is still accepted for older app builds)
export const employeeSignIn = async (req, res) => {
    const { identifier, email, password } = req.body;
    const login = String(identifier ?? email ?? "").trim();

    try {
        if (!login || !password) {
            return res.status(400).json({ message: "Enter your email or phone number and password." });
        }

        let employee;
        if (looksLikePhone(login)) {
            const query = phoneMatchQuery(login);
            const matches = query ? await Employee.find(query).limit(2) : [];
            if (matches.length > 1) {
                // legacy data: the same number was saved on two employees. Never guess which one is meant.
                return res.status(409).json({ message: "This phone number is linked to more than one account. Please sign in with your email or contact the admin." });
            }
            employee = matches[0];
        } else {
            employee = await Employee.findOne({ email: login });
        }
        if (!employee) {
            return res.status(404).json({ message: "Employee not found" });
        }

        // Verify the password
        const isPasswordValid = await bcrypt.compare(password, employee.password);
        if (!isPasswordValid) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        res.status(200).json(await buildEmployeeSession(employee));
    } catch (error) {
        console.error("Error during employee sign-in:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};


// Identity documents are for admins only; colleagues see the contact and work details.
const visibleFields = (req) => (req.user?.model === "Admin"
    ? "-password -otp -otpExpires"
    : "-password -otp -otpExpires -aadhar -aadharImages -dl -dlImage -expoPushToken");

export const getAllEmployee = async (req, res) => {
    try {
        // Extract query parameters from the request
        // Only these filters: the query string must never become a free database query.
        const query = {};
        for (const key of ['position', 'city', 'state', 'status', 'email', 'phone']) {
            if (typeof req.query[key] === 'string' && req.query[key]) query[key] = req.query[key];
        }

        // Fetch employees based on the query, or fetch all if no query is provided
        const employees = await Employee.find(query).select(visibleFields(req));

        // Check if employees exist
        if (!employees.length) {
            return res.status(404).json({ message: "No employees found" });
        }

        // Send the filtered or full employee data
        res.status(200).json({ message: "Employees fetched successfully", employees });
    } catch (error) {
        console.error("Error fetching employees:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};
export const deleteEmployeeById = async (req, res) => {
    try {
        const { id } = req.params;

        // Find the employee by ID to get image paths
        const employee = await Employee.findById(id);

        if (!employee) {
            return res.status(404).json({ message: "Employee not found" });
        }

        // Helper to delete a file if it exists
        const deleteFileIfExists = (filePath) => {
            if (filePath && fs.existsSync(path.join(process.cwd(), filePath))) {
                fs.unlink(path.join(process.cwd(), filePath), (err) => {
                    if (err) {
                        console.error(`Error deleting ${filePath}:`, err);
                    } else {
                        console.log(`Deleted: ${filePath}`);
                    }
                });
            }
        };

        // Delete associated images
        deleteFileIfExists(employee.profileImage);
        deleteFileIfExists(employee.aadharImages.front);
        deleteFileIfExists(employee.aadharImages.back);
        deleteFileIfExists(employee.dlImage);

        // Delete the employee
        await Employee.findByIdAndDelete(id);

        // Fetch all remaining employees
        const getAllEmployees = await Employee.find({}).select(SAFE);

        res.status(200).json({
            employees: getAllEmployees,
            message: "Employee and images deleted successfully"
        });

    } catch (error) {
        console.log(error);
        res.status(500).json({ message: "Internal server error" });
    }
};


export const updateEmployeeById = async (req, res) => {
    try {
        const { id } = req.params;

        // Find employee
        const employee = await Employee.findById(id);
        if (!employee) {
            return res.status(404).json({ message: "Employee not found" });
        }

        // Phone: only touched when sent; must be valid and not used by another employee
        let nextPhone = employee.phone;
        if (req.body.phone !== undefined && String(req.body.phone).trim() !== "") {
            const localPhone = localNumber(req.body.phone);
            if (!localPhone) {
                return res.status(400).json({ message: INVALID_PHONE });
            }
            const clash = await Employee.findOne({ ...phoneMatchQuery(localPhone), _id: { $ne: id } }).select("_id").lean();
            if (clash) {
                return res.status(400).json({ message: DUPLICATE_PHONE });
            }
            nextPhone = localPhone;
        }

        // Role: only checked when it changes, so staff with an old value can still be edited
        let position = employee.position;
        if (req.body.position && normalizeRoleKey(req.body.position) !== normalizeRoleKey(position)) {
            const role = await findRole(req.body.position);
            if (!role) return res.status(400).json({ message: "Choose a valid role for this employee." });
            position = role.key;
        }

        const email = String(req.body.email ?? employee.email).trim();
        if (!EMAIL.test(email)) return res.status(400).json({ message: "Enter a valid e-mail address." });
        if (await Employee.exists({ email, _id: { $ne: id } })) return res.status(400).json({ message: DUPLICATE_EMAIL });

        let profileImage = employee.profileImage; // keep existing by default

        if (req.file) {
            // --- build new filename like creation ---
            const empCode = employee.referralCode || `EMP${employee._id}`;
            const ext = path.extname(req.file.originalname); // keep same extension (.jpg/.png)
            const fileName = `${empCode}-profileImage${ext}`;
            const uploadDir = path.join("uploads", "employees", "profile");
            const filePath = path.join(uploadDir, fileName);

            // --- ensure folder exists ---
            fs.mkdirSync(uploadDir, { recursive: true });

            // --- delete old image if exists ---
            if (employee.profileImage) {
                const oldPath = path.join(process.cwd(), employee.profileImage.replace(/^\//, ""));
                if (fs.existsSync(oldPath)) {
                    fs.unlinkSync(oldPath);
                }
            }

            // --- move uploaded file to correct location ---
            fs.renameSync(req.file.path, filePath);

            // --- save DB path with leading "/" ---
            profileImage = `/uploads/employees/profile/${fileName}`;
        }

        // --- update employee ---
        const updatedEmployee = await Employee.findByIdAndUpdate(
            id,
            {
                firstName: req.body.firstName,
                lastName: req.body.lastName,
                email,
                phone: nextPhone,
                position,
                address: req.body.address,
                city: req.body.city,
                state: req.body.state,
                pinCode: req.body.pinCode,
                aadhar: req.body.aadhar,
                dl: req.body.dl,
                profileImage,
            },
            { new: true }
        ).select(SAFE);

        res.status(200).json({
            message: "Employee updated successfully",
            employee: updatedEmployee,
        });
    } catch (error) {
        if (error?.code === 11000 && error.keyPattern?.phone) {
            return res.status(400).json({ message: DUPLICATE_PHONE });
        }
        console.error("Error updating employee:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};


export const getEmployeeById = async (req, res) => {
    try {
        const { id } = req.params;
        const employee = await Employee.findById(id).select(visibleFields(req));
        if (!employee) {
            return res.status(404).json({ message: "Employee not found" });
        }
        res.status(200).json({ message: "Employee fetched successfully", employee });
    } catch (error) {
        console.error("Error fetching employee by ID:", error);
        res.status(500).json({ message: "Internal server error" });
    }
};