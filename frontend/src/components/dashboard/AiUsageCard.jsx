import { Sparkles } from 'lucide-react';

/** AI token usage breakdown for the dashboard. */
const AiUsageCard = ({ aiUsage }) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
    <div className="flex items-center gap-3 mb-4">
      <div className="p-2 bg-amber-100 rounded-lg">
        <Sparkles className="h-5 w-5 text-amber-600" />
      </div>
      <h2 className="text-lg font-semibold text-gray-900">AI Usage</h2>
    </div>

    {aiUsage.monthlyUsage && aiUsage.monthlyUsage.length > 0 ? (
      <div className="space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-2 font-medium text-gray-600">Month</th>
                <th className="text-right py-2 font-medium text-gray-600">Tokens</th>
                <th className="text-right py-2 font-medium text-gray-600">Requests</th>
                <th className="text-right py-2 font-medium text-gray-600">Cost (SEK)</th>
              </tr>
            </thead>
            <tbody>
              {aiUsage.monthlyUsage.map((month, idx) => (
                <tr key={idx} className={idx === 0 ? 'bg-amber-50' : ''}>
                  <td className="py-2 text-gray-900">
                    {month.monthName} {month.year}
                    {idx === 0 && <span className="ml-2 text-xs text-amber-600 font-medium">(current)</span>}
                  </td>
                  <td className="py-2 text-right text-gray-700">{month.totalTokens?.toLocaleString('en-US')}</td>
                  <td className="py-2 text-right text-gray-700">{month.requestCount}</td>
                  <td className="py-2 text-right text-gray-900 font-medium">{Number(month.costSek).toFixed(2)} kr</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-300 font-semibold">
                <td className="py-2 text-gray-900">Total</td>
                <td className="py-2 text-right text-gray-900">{aiUsage.totalTokens?.toLocaleString('en-US')}</td>
                <td className="py-2 text-right text-gray-900">{aiUsage.totalRequests}</td>
                <td className="py-2 text-right text-gray-900">{Number(aiUsage.totalCostSek).toFixed(2)} kr</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {aiUsage.currentModel && (
          <div className="pt-3 border-t border-gray-200">
            <p className="text-xs text-gray-500 mb-1">Active model:</p>
            <span className="inline-flex items-center px-2 py-1 bg-green-100 text-green-800 text-xs rounded font-medium">
              {aiUsage.currentModel}
            </span>
          </div>
        )}

        {aiUsage.modelUsage && aiUsage.modelUsage.length > 0 && (
          <div className="pt-3 border-t border-gray-200">
            <p className="text-xs text-gray-500 mb-2">Models used:</p>
            <div className="flex flex-wrap gap-2">
              {aiUsage.modelUsage.map((model, idx) => (
                <span key={idx} className="inline-flex items-center px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded">
                  {model.model} ({model.totalTokens?.toLocaleString('en-US')} tokens)
                </span>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs text-gray-400 mt-2">
          Exchange rate: 1 USD = {aiUsage.usdToSekRate} SEK
        </p>
      </div>
    ) : (
      <p className="text-gray-500 text-sm">No AI usage recorded yet.</p>
    )}
  </div>
);

export default AiUsageCard;
