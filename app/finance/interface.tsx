import { wallet_type, payment_status, finance_transaction_type } from "./enum";
import { Timestamp } from "firebase/firestore";


// Wallet Collection = finance_wallet
// Finance Transaction Collection = finance_transaction (keeps IncomeTransaction, ExpenseTransaction, TransferTransaction)

export interface WalletCollection {
    wallet_id: string;
    wallet_name: string;
    wallet_type: wallet_type;
    bank_provider: string;
    bank_account: string;
    bank_account_name: string;
    total: number;
    updated_date?: Timestamp;
    created_date?: Timestamp;
}

export interface FinanceTransactionItem {
    name: string;
    type: string;
    amount: string;
}

export interface FinancePaymentDetails {
    payment_method: string;
    payment_date: Timestamp;
    wallet_id: string;
    wallet_name?: string;
    payment_amount: number;
    payment_image?: string;
}

export interface IncomeTransaction {
    transaction_id?: string;
    transaction_type?: finance_transaction_type.INCOME;
    created_date?: Timestamp
    updated_date?: Timestamp;
    client_name?: string;
    client_address?: string;
    branch_name?: string;
    branch_id?: string;
    tax_id?: string;
    client_tel?: string;
    client_email?: string;
    items?: FinanceTransactionItem[];
    total_amount?: number;
    total_amount_no_vat?: number;
    total_vat?: number;
    notes?: string;
    payment_status?: payment_status;
    payment_deatils?:FinancePaymentDetails;
}

export interface ExpenseTransaction {
    transaction_id?: string;
    transaction_type?: finance_transaction_type.EXPENSE;
    created_date?: Timestamp
    updated_date?: Timestamp;
    client_name?: string;
    client_address?: string;
    branch_name?: string;
    branch_id?: string;
    tax_id?: string;
    client_tel?: string;
    client_email?: string;
    items?: FinanceTransactionItem[];
    total_amount?: number;
    total_amount_no_vat?: number;
    total_vat?: number;
    notes?: string;
    payment_status?: payment_status;
    payment_deatils?:FinancePaymentDetails;
}     

export interface TransferTransaction {
    transaction_id?: string;
    transaction_type?: finance_transaction_type.TRANSFER;
    from_wallet_id?: string;
    to_wallet_id?: string;
    created_date?: Timestamp
    updated_date?: Timestamp;
    total_amount?: number;
}

// Excel Export Interfaces for Finance Transactions
export interface FinanceIncomeExcelRow {
    'ลำดับ': string;
    'รหัสรายการ': string;
    'วันที่': string;
    'ผู้ติดต่อ': string;
    'รายการ': string;
    'หมายเหตุ': string;
    'ยอดรวมก่อนภาษี': number | { f: string };
    'ภาษีมูลค่าเพิ่ม': number | { f: string };
    'ยอดรวมสุทธิ': number | { f: string };
    'สถานะการชำระ': string;
    'ช่องทางชำระ': string;
}

export interface FinanceExpenseExcelRow {
    'ลำดับ': string;
    'รหัสรายการ': string;
    'วันที่': string;
    'ผู้ติดต่อ': string;
    'รายการ': string;
    'หมายเหตุ': string;
    'ยอดรวมก่อนภาษี': number | { f: string };
    'ภาษีมูลค่าเพิ่ม': number | { f: string };
    'ยอดรวมสุทธิ': number | { f: string };
    'สถานะการชำระ': string;
    'ช่องทางชำระ': string;
}