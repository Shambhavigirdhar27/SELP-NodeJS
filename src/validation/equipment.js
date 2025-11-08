import { body } from 'express-validator';


export const equipmentRules = [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('category').trim().notEmpty().withMessage('Category is required'),
    body('condition').isIn(['GOOD','FAIR','POOR']).withMessage('Condition invalid'),
    body('totalQty').isInt({ min: 0 }).withMessage('Total quantity must be >= 0')
];