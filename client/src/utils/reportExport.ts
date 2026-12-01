import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { strToU8, zipSync } from 'fflate';

export class ReportExporter {
  static async exportToPDF(elementId: string, filename: string, title: string) {
    try {
      const element = document.getElementById(elementId);
      if (!element) {
        throw new Error('Report element not found');
      }

      // Create canvas from HTML element
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff'
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      
      // Calculate dimensions
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;
      const imgY = 30;

      // Add title
      pdf.setFontSize(16);
      pdf.setFont('helvetica', 'bold');
      pdf.text(title, pdfWidth / 2, 20, { align: 'center' });

      // Add image
      pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);

      // Add footer
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Generated on ${new Date().toLocaleString()}`, 10, pdfHeight - 10);
      pdf.text('ProfitPilot ERP System', pdfWidth - 10, pdfHeight - 10, { align: 'right' });

      // Save PDF
      pdf.save(filename);
    } catch (error) {
      console.error('PDF export error:', error);
      throw new Error('Failed to export PDF');
    }
  }

  // Print cashbook transactions
  static async printCashbook(transactions: any[], accountName: string) {
    try {
      const printContent = document.createElement('div');
      printContent.id = 'cashbook-print';
      printContent.innerHTML = `
        <div style="padding: 20px; font-family: Arial, sans-serif;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #1f2937; margin-bottom: 10px;">CASHBOOK REPORT</h1>
            <h2 style="color: #6b7280;">${accountName}</h2>
            <p style="color: #6b7280;">Period: ${new Date().toLocaleDateString()}</p>
          </div>
          
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 30px;">
            <thead>
              <tr style="background-color: #f9fafb;">
                <th style="border: 1px solid #e5e7eb; padding: 8px; text-align: left;">Date</th>
                <th style="border: 1px solid #e5e7eb; padding: 8px; text-align: left;">Description</th>
                <th style="border: 1px solid #e5e7eb; padding: 8px; text-align: right;">Receipt</th>
                <th style="border: 1px solid #e5e7eb; padding: 8px; text-align: right;">Payment</th>
                <th style="border: 1px solid #e5e7eb; padding: 8px; text-align: right;">Balance</th>
              </tr>
            </thead>
            <tbody>
              ${transactions.map((transaction: any) => `
                <tr>
                  <td style="border: 1px solid #e5e7eb; padding: 8px;">${new Date(transaction.transactionDate).toLocaleDateString()}</td>
                  <td style="border: 1px solid #e5e7eb; padding: 8px;">${transaction.description}</td>
                  <td style="border: 1px solid #e5e7eb; padding: 8px; text-align: right;">
                    ${transaction.transactionType === 'RECEIPT' ? `₦${transaction.amount.toLocaleString()}` : ''}
                  </td>
                  <td style="border: 1px solid #e5e7eb; padding: 8px; text-align: right;">
                    ${transaction.transactionType === 'PAYMENT' ? `₦${transaction.amount.toLocaleString()}` : ''}
                  </td>
                  <td style="border: 1px solid #e5e7eb; padding: 8px; text-align: right;">₦${transaction.runningBalance.toLocaleString()}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          
          <div style="margin-top: 40px; text-align: center; color: #6b7280; font-size: 12px;">
            Generated on ${new Date().toLocaleString()} | ProfitPilot ERP System
          </div>
        </div>
      `;
      
      document.body.appendChild(printContent);
      
      await this.exportToPDF(
        'cashbook-print',
        `cashbook-${accountName.replace(/\s+/g, '-')}-${new Date().toISOString().split('T')[0]}.pdf`,
        `Cashbook Report - ${accountName}`
      );
      
      document.body.removeChild(printContent);
    } catch (error) {
      console.error('Print cashbook error:', error);
      throw new Error('Failed to print cashbook');
    }
  }

  static exportToCSV(data: any[], columns: any[], filename: string) {
    try {
      if (!Array.isArray(data)) {
        throw new Error('Export data must be an array');
      }

      const rows = [
        columns.map((column) => column.header),
        ...data.map((item) => columns.map((column) => this.getColumnValue(item, column))),
      ];
      const csvContent = '\uFEFF' + rows
        .map((row) => row.map((field) => `"${String(field ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\r\n');

      this.downloadBlob(
        new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
        filename,
      );
    } catch (error) {
      console.error('CSV export error:', error);
      throw new Error('Failed to export CSV');
    }
  }

  static exportToExcel(data: any[], columns: any[], filename: string) {
    try {
      if (!Array.isArray(data)) {
        throw new Error('Export data must be an array');
      }

      const rows = [
        columns.map((column) => column.header),
        ...data.map((item) => columns.map((column) => this.getColumnValue(item, column))),
      ];
      const columnName = (index: number) => {
        let value = index + 1;
        let name = '';
        while (value > 0) {
          const remainder = (value - 1) % 26;
          name = String.fromCharCode(65 + remainder) + name;
          value = Math.floor((value - 1) / 26);
        }
        return name;
      };
      const xmlEscape = (value: string) => value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
      const cellXml = (value: any, reference: string) => {
        if (typeof value === 'number' && Number.isFinite(value)) {
          return `<c r="${reference}"><v>${value}</v></c>`;
        }
        if (typeof value === 'boolean') {
          return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
        }
        const text = value instanceof Date
          ? value.toISOString()
          : String(value ?? '');
        return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(text)}</t></is></c>`;
      };
      const sheetRows = rows.map((row, rowIndex) => {
        const rowNumber = rowIndex + 1;
        const cells = row.map((value, columnIndex) =>
          cellXml(value, `${columnName(columnIndex)}${rowNumber}`),
        ).join('');
        return `<row r="${rowNumber}">${cells}</row>`;
      }).join('');

      const files = {
        '[Content_Types].xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '</Types>',
        ),
        '_rels/.rels': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>',
        ),
        'xl/workbook.xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>',
        ),
        'xl/_rels/workbook.xml.rels': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '</Relationships>',
        ),
        'xl/worksheets/sheet1.xml': strToU8(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          `<sheetData>${sheetRows}</sheetData></worksheet>`,
        ),
      };
      const workbookBytes = zipSync(files, { level: 6 });
      this.downloadBlob(
        new Blob([workbookBytes.buffer as ArrayBuffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`,
      );
    } catch (error) {
      console.error('Excel export error:', error);
      throw new Error('Failed to export Excel workbook');
    }
  }

  private static getColumnValue(item: any, column: any): any {
    const value = typeof column.cell === 'function'
      ? column.cell(item)
      : this.getNestedValue(item, column.key);
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map((part) => this.getDisplayValue(part)).join('');
    return this.getDisplayValue(value);
  }

  private static getDisplayValue(value: any): any {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object' && value.props) {
      return this.getDisplayValue(value.props.children);
    }
    if (Array.isArray(value)) return value.map((part) => this.getDisplayValue(part)).join('');
    if (typeof value === 'object') return JSON.stringify(value);
    return value;
  }

  private static downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private static getNestedValue(obj: any, path: string): any {
    if (!path || !obj) return '';
    
    if (path.includes('.')) {
      const keys = path.split('.');
      let value = obj;
      for (const key of keys) {
        value = value?.[key];
        if (value === undefined || value === null) break;
      }
      return value;
    }
    
    return obj[path];
  }

  // Specific export methods for different report types
  static async exportBalanceSheet(data: any, format: 'pdf' | 'csv' | 'xlsx') {
    const filename = `balance-sheet-${new Date().toISOString().split('T')[0]}.${format}`;
    
    if (format === 'pdf') {
      await this.exportToPDF('balance-sheet-content', filename, 'Balance Sheet');
    } else {
      // Create flattened data for CSV/Excel
      const flatData = [
        ...data.assets?.map((item: any) => ({ ...item, category: 'Assets' })) || [],
        ...data.liabilities?.map((item: any) => ({ ...item, category: 'Liabilities' })) || [],
        ...data.equity?.map((item: any) => ({ ...item, category: 'Equity' })) || []
      ];
      
      const columns = [
        { key: 'category', header: 'Category' },
        { key: 'accountCode', header: 'Account Code' },
        { key: 'accountName', header: 'Account Name' },
        { key: 'balance', header: 'Balance' }
      ];
      
      if (format === 'csv') {
        this.exportToCSV(flatData, columns, filename);
      } else {
        this.exportToExcel(flatData, columns, filename);
      }
    }
  }

  static async exportProfitLoss(data: any, format: 'pdf' | 'csv' | 'xlsx') {
    const filename = `profit-loss-${new Date().toISOString().split('T')[0]}.${format}`;
    
    if (format === 'pdf') {
      await this.exportToPDF('profit-loss-content', filename, 'Profit & Loss Statement');
    } else {
      const flatData = [
        ...data.revenues?.map((item: any) => ({ ...item, category: 'Revenue' })) || [],
        ...data.expenses?.map((item: any) => ({ ...item, category: 'Expense' })) || []
      ];
      
      const columns = [
        { key: 'category', header: 'Category' },
        { key: 'accountCode', header: 'Account Code' },
        { key: 'accountName', header: 'Account Name' },
        { key: 'amount', header: 'Amount' }
      ];
      
      if (format === 'csv') {
        this.exportToCSV(flatData, columns, filename);
      } else {
        this.exportToExcel(flatData, columns, filename);
      }
    }
  }

  static async exportGenericReport(
    data: any[], 
    columns: any[], 
    reportName: string, 
    format: 'pdf' | 'csv' | 'xlsx'
  ) {
    const filename = `${reportName.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().split('T')[0]}.${format}`;
    
    if (format === 'pdf') {
      await this.exportToPDF('report-content', filename, reportName);
    } else if (format === 'csv') {
      this.exportToCSV(data, columns, filename);
    } else {
      this.exportToExcel(data, columns, filename);
    }
  }
}
